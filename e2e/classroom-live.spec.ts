import { expect, test, type Page } from "@playwright/test";

const baseUrl = process.env.E2E_STAGING_URL;
const tenant = process.env.E2E_STAGING_TENANT;
const sessionId = process.env.E2E_STAGING_SESSION_ID;
const childId = process.env.E2E_STAGING_CHILD_ID;
const teacher = { email: process.env.E2E_TEACHER_EMAIL, pin: process.env.E2E_TEACHER_PIN };
const parent = { email: process.env.E2E_PARENT_EMAIL, pin: process.env.E2E_PARENT_PIN };

test.use({
  trace: "off",
  screenshot: "off",
  video: "off",
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

async function signIn(page: Page, loginUrl: string, email: string, pin: string) {
  await page.goto(loginUrl);
  await page.getByLabel("Email or Mobile Number").fill(email);
  await page.getByLabel("PIN", { exact: true }).fill(pin);
  const response = page.waitForResponse((res) => res.url().includes("/api/auth/login") && res.request().method() === "POST");
  await button(page, "Sign In").click();
  expect((await response).ok()).toBe(true);
}

test("staging teacher and parent join the same class, exchange chat and record attendance", async ({ browser }) => {
  test.skip(!baseUrl, "Set E2E_STAGING_URL to run against a dedicated staging class.");
  test.setTimeout(120_000);
  if (!baseUrl || !tenant || !sessionId || !childId || !teacher.email || !teacher.pin || !parent.email || !parent.pin) {
    throw new Error("Set the staging tenant, session ID, child ID, and both test account credentials.");
  }
  if (!/^[a-z0-9-]+$/.test(tenant) || !/^[a-f0-9-]{36}$/i.test(sessionId)) {
    throw new Error("Use a tenant slug and a scheduled session UUID.");
  }
  const portal = new URL(`/t/${tenant}/`, baseUrl);
  const teacherContext = await browser.newContext({ permissions: ["camera", "microphone"] });
  const parentContext = await browser.newContext({ permissions: ["camera", "microphone"] });
  try {
    const host = await teacherContext.newPage();
    const attendee = await parentContext.newPage();
    await signIn(host, new URL("login", portal).href, teacher.email, teacher.pin);
    await expect(host).toHaveURL(/\/teacher\/?$/);
    const hostJoin = host.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith(`/api/sessions/${sessionId}/jitsi-join`) && response.ok());
    await host.goto(new URL(`teacher/live/${sessionId}?engine=native`, portal).href);
    await button(host, "Join now").click();
    await expect(button(host, "Chat with everyone")).toBeEnabled();
    const joinResponse = await hostJoin;
    const attendanceUrl = new URL("attendance", joinResponse.url());
    const authorization = await joinResponse.request().headerValue("authorization");
    if (!authorization) throw new Error("Teacher join request had no authorization header.");
    const readAttendance = async () => {
      const response = await teacherContext.request.get(attendanceUrl.href, { headers: { authorization } });
      expect(response.status()).toBe(200);
      return (await response.json() as {
        childId: string | null; joinedAtUtc: string | null; leftAtUtc: string | null;
      }[]).filter((row) => row.childId === childId);
    };

    await signIn(attendee, new URL("login", portal).href, parent.email, parent.pin);
    await expect(attendee).toHaveURL(/\/parent\/?$/);
    await attendee.goto(new URL(`parent/live/${sessionId}?engine=native`, portal).href);
    await button(attendee, "Join now").click();
    await expect(button(attendee, "Chat with everyone")).toBeEnabled({ timeout: 45_000 });
    await expect.poll(readAttendance).toEqual([expect.objectContaining({
      joinedAtUtc: expect.any(String), leftAtUtc: null,
    })]);

    for (const page of [host, attendee]) await button(page, "Chat with everyone").click();
    for (const [sender, recipient] of [[host, attendee], [attendee, host]]) {
      const message = `Staging smoke ${Date.now()}`;
      await sender.getByRole("textbox", { name: "Message" }).fill(message);
      await button(sender, "Send message").click();
      await expect(recipient.getByText(message, { exact: true })).toBeVisible();
    }
    await button(attendee, "Leave class").click();
    await button(attendee, "Leave").click();
    await expect(attendee).not.toHaveURL(/\/live\//);
    await expect.poll(readAttendance).toEqual([expect.objectContaining({
      joinedAtUtc: expect.any(String), leftAtUtc: expect.any(String),
    })]);
    await button(host, "Leave or end the class").click();
    await host.getByRole("button", { name: /^Just leave for now/ }).click();
    await expect(host).not.toHaveURL(/\/live\//);
  } finally {
    await Promise.all([teacherContext.close(), parentContext.close()]);
  }
});
