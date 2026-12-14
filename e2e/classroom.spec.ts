import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import ts from "typescript";
import type { ApiClassSession } from "../src/api/sessions";
import type { FakeLib } from "../src/features/classroom/native/fakeLibJitsi";

const tenant = "/t/academy-one";
const sessionId = "74e75a82-cdda-423f-a7c9-758aad8eed57";
const ownerId = "c3402ca9-a306-4d3c-812c-f9eff2c659bb";
const personalRoom = { roomId: "personal-browser-test", ownerId, domain: "meet.test", token: "personal-test-token" };
const api = /^https?:\/\/[^/]+\/(?:__api\/)?(?:t\/[a-z0-9-]+\/)?(?:api\/|hubs\/)/;
const fakeLibrary = ts.transpileModule(
  readFileSync(new URL("../src/features/classroom/native/fakeLibJitsi.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
test.use({
  actionTimeout: 10_000,
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

async function classroomFixture(page: Page, role: "Teacher" | "Parent", options: {
  joinStatus?: number;
  type?: ApiClassSession["type"];
  status?: ApiClassSession["status"];
  studentBound?: boolean;
} = {}) {
  const { joinStatus = 200, type = "Regular", status = "Scheduled", studentBound = false } = options;
  const calls: { method: string; path: string; body: unknown }[] = [];
  const hubCalls: { target: string; arguments: unknown[] }[] = [];
  const session = {
    id: sessionId, batchName: type === "Regular" ? "Browser test class" : null, teacherName: "Test Teacher",
    demoChildName: type === "Demo" ? "Demo learner" : null,
    type, status, meetingRoomId: type === "Demo" ? "demo-browser-test" : "browser-test",
    scheduledStartAtUtc: new Date(Date.now() - 60_000).toISOString(),
    scheduledEndAtUtc: new Date(Date.now() + 30 * 60_000).toISOString(),
  };
  await page.route(api, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    calls.push({ method: request.method(), path, body: request.postDataJSON() });
    if (path.endsWith("/api/auth/login") || path.endsWith("/api/auth/me")) {
      return route.fulfill({ json: {
        tenantCode: "academy-one", accessToken: "classroom-test-token", expiresAtUtc: "2099-01-01T00:00:00Z",
        user: { id: role === "Teacher" ? ownerId : "test-user", firstName: "Test", lastName: role, fullName: `Test ${role}`,
          email: "classroom@example.test", role, status: "Active", timeZoneId: "UTC" },
        permissions: [], defaultRoute: role === "Teacher" ? "/teacher" : "/parent",
      } });
    }
    if (path.endsWith("/api/sessions/mine")) return route.fulfill({ json: [session] });
    if (path.endsWith("/api/users/me/meeting-room")) return route.fulfill({ json: personalRoom });
    if (path.endsWith("/api/users/me/meeting-room/short-link")) {
      return route.fulfill({ json: { url: `${tenant}/join/personal/${ownerId}` } });
    }
    if (path.endsWith(`/api/users/${ownerId}/meeting-room/guest-join`)) {
      return route.fulfill({ json: { ...personalRoom, room: personalRoom.roomId, ownerName: "Test Teacher", hubToken: "personal-guest-token" } });
    }
    if (path.endsWith("/api/sessions/guest-join")) {
      return route.fulfill({ json: {
        sessionId, room: session.meetingRoomId, domain: "meet.test", token: "class-guest-token",
        displayName: studentBound ? "Test Learner" : "Guest", skipPrejoin: studentBound,
        isDemoGuest: type === "Demo", hubToken: "class-guest-hub-token",
      } });
    }
    if (path.endsWith(`/api/sessions/${sessionId}/jitsi-join`)) {
      return joinStatus === 200
        ? route.fulfill({ json: { sessionId, domain: "meet.test", room: session.meetingRoomId, token: "test-meeting-token" } })
        : route.fulfill({ status: joinStatus, json: { detail: "You do not have access to this session." } });
    }
    if (path.endsWith(`/api/sessions/${sessionId}/complete`)) {
      return route.fulfill({ json: { ...session, status: "Completed" } });
    }
    if (path.endsWith("/hubs/classroom/negotiate")) {
      return route.fulfill({ json: {
        negotiateVersion: 1, connectionId: "classroom-test", connectionToken: "classroom-test",
        availableTransports: [{ transport: "WebSockets", transferFormats: ["Text"] }],
      } });
    }
    return route.fulfill({ json: [] });
  });
  await page.routeWebSocket(/\/hubs\/classroom(?:\?|$)/, (socket) => {
    const send = (message: object) => socket.send(`${JSON.stringify(message)}\x1e`);
    socket.onMessage((data) => {
      for (const frame of String(data).split("\x1e").filter(Boolean)) {
        const message = JSON.parse(frame);
        if (message.protocol === "json") send({});
        if (message.type === 6) send({ type: 6 });
        if (message.type === 1) {
          hubCalls.push(message);
          if (message.invocationId !== undefined) send({ type: 3, invocationId: message.invocationId });
        }
      }
    });
  });
  await page.addInitScript({
    content: `(() => {
      const exports = {};
      ${fakeLibrary}
      const fake = exports.createFakeLib({
        moderator: ${role === "Teacher"},
        makeStream(kind) {
          const source = fake.lastConference?.localTracks.find((track) => track.getType() === kind);
          return source?.stream?.clone() ?? null;
        },
      });
      const makeLocalTracks = fake.createLocalTracks;
      fake.createLocalTracks = async (options) => {
        const tracks = await makeLocalTracks(options);
        for (const track of tracks) {
          const audio = track.getType() === "audio";
          track.stream = await navigator.mediaDevices.getUserMedia({ audio, video: !audio });
        }
        return tracks;
      };
      window.JitsiMeetJS = fake;
      window.config = { hosts: { domain: "meet.test", muc: "conference.meet.test" } };
    })();`,
  });
  return { calls, hubCalls };
}

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

async function signIn(page: Page, portal: "teacher" | "parent") {
  await page.goto(`${tenant}/login`);
  await page.getByLabel("Email or Mobile Number").fill("classroom@example.test");
  await page.getByLabel("PIN", { exact: true }).fill("1234");
  await button(page, "Sign In").click();
  await expect(page).toHaveURL(`${tenant}/${portal}`);
}

async function toggle(page: Page, initial: string, changed: string) {
  await button(page, initial).click();
  await expect(button(page, changed)).toBeVisible();
  await button(page, changed).click();
  await expect(button(page, initial)).toBeVisible();
}

async function expectRenderedCamera(camera: ReturnType<Page["locator"]>) {
  await expect(camera).toBeVisible();
  await expect.poll(() => camera.evaluate((video: HTMLVideoElement) => (
    video.videoWidth > 0 && video.videoHeight > 0 && !video.paused &&
    video.getVideoPlaybackQuality().totalVideoFrames > 0 &&
    getComputedStyle(video).opacity === "1"
  ))).toBe(true);
}

async function expectRemoteAudio(page: Page) {
  await expect.poll(() => page.locator("audio").evaluateAll((elements) =>
    elements.some((element) => {
      const audio = element as HTMLAudioElement;
      const stream = audio.srcObject;
      return stream instanceof MediaStream && stream.getAudioTracks().some((track) =>
        track.enabled && track.readyState === "live") && !audio.paused && audio.currentTime > 0;
    }),
  )).toBe(true);
}

function localMicrophone(page: Page) {
  return page.evaluate(() => {
    const conference = (window.JitsiMeetJS as FakeLib).lastConference;
    const track = conference?.localTracks.find((candidate) => candidate.getType() === "audio")
      ?.stream?.getAudioTracks()[0];
    return { enabled: track?.enabled, readyState: track?.readyState };
  });
}

async function checkCallMedia(page: Page, room: string, initiallyMuted: boolean, screenshot?: string) {
  await expect(button(page, initiallyMuted ? "Turn on microphone" : "Turn off microphone")).toBeEnabled();
  await expect.poll(() => page.evaluate(() => (window.JitsiMeetJS as FakeLib).lastConference?.room)).toBe(room);
  await expect.poll(() => localMicrophone(page)).toEqual({ enabled: !initiallyMuted, readyState: "live" });
  const camera = page.locator("video:visible");
  await expectRenderedCamera(camera);
  if (screenshot) {
    await test.info().attach(screenshot, { body: await page.screenshot(), contentType: "image/png" });
  }
  if (initiallyMuted) await button(page, "Turn on microphone").click();
  await button(page, "Turn off microphone").click();
  await expect(button(page, "Turn on microphone")).toBeVisible();
  await expect.poll(() => localMicrophone(page)).toEqual({ enabled: false, readyState: "live" });
  await button(page, "Turn on microphone").click();
  await expect(button(page, "Turn off microphone")).toBeVisible();
  await expect.poll(() => localMicrophone(page)).toEqual({ enabled: true, readyState: "live" });
  await button(page, "Turn off camera").click();
  await expect(button(page, "Turn on camera")).toBeVisible();
  await expect(camera).toHaveCount(0);
  await button(page, "Turn on camera").click();
  await expect(button(page, "Turn off camera")).toBeVisible();
  await expectRenderedCamera(camera);
}

async function checkIncomingMedia(page: Page) {
  await page.evaluate(() => {
    (window.JitsiMeetJS as FakeLib).lastConference!.remoteJoin("media-attendee", "Media Attendee");
  });
  const cameras = page.locator("video:visible");
  await expect(cameras).toHaveCount(2);
  await expectRenderedCamera(cameras.nth(0));
  await expectRenderedCamera(cameras.nth(1));
  await expectRemoteAudio(page);
}

test("teacher signs in, starts a scheduled class, uses meeting controls and completes it", async ({ page }) => {
  const { calls, hubCalls } = await classroomFixture(page, "Teacher");
  await signIn(page, "teacher");
  await page.goto(`${tenant}/teacher/classes`);
  const row = page.getByRole("row", { name: /Browser test class/ });
  await row.getByRole("button", { name: "Start Class" }).click();
  await expect(page).toHaveURL(new RegExp(`/teacher/live/${sessionId}$`));
  await button(page, "Join now").click();
  await expect.poll(() => hubCalls.some((call) => call.target === "JoinSession" && call.arguments[0] === sessionId)).toBe(true);

  await test.step("microphone mutes the live track and camera renders frames after a toggle", async () => {
    await checkCallMedia(page, "browser-test", false, "Camera preview in the scheduled classroom");
    await toggle(page, "Present now", "Stop presenting");
  });
  await test.step("reactions, waiting room, and mute all", async () => {
    await button(page, "Send a reaction").click();
    await page.getByRole("button", { name: /^React / }).first().click();
    await page.keyboard.press("Escape");
    await button(page, "Waiting Room").click();
    await expect(button(page, "Waiting Room: On")).toHaveAttribute("aria-pressed", "true");
    await page.evaluate(() => {
      const fake = window.JitsiMeetJS as FakeLib;
      const conference = fake.lastConference!;
      conference.remoteJoin("student", "Test Student");
      conference.emit(fake.events.conference.LOBBY_USER_JOINED, "admit", "Waiting Student");
      conference.emit(fake.events.conference.LOBBY_USER_JOINED, "deny", "Unexpected Visitor");
    });
    await expectRemoteAudio(page);
    const conferenceCalls = () => page.evaluate(() => (window.JitsiMeetJS as FakeLib).lastConference!.calls);
    await expect.poll(conferenceCalls).toEqual(expect.arrayContaining([
      expect.arrayContaining([expect.stringMatching(/^(broadcastEndpointMessage|sendEndpointMessage)$/)]),
    ]));
    await button(page, "People").click();
    const people = page.getByRole("complementary", { name: "People" });
    await people.getByRole("listitem").filter({ hasText: "Waiting Student" }).getByRole("button", { name: "Admit" }).click();
    await people.getByRole("listitem").filter({ hasText: "Unexpected Visitor" }).getByRole("button", { name: "Deny" }).click();
    await expect.poll(conferenceCalls).toEqual(expect.arrayContaining([
      ["lobbyApproveAccess", "admit"], ["lobbyDenyAccess", "deny"],
    ]));
    await button(page, "Close panel").click();
    await button(page, "Waiting Room: On").click();
    await expect(button(page, "Waiting Room")).toHaveAttribute("aria-pressed", "false");
    await button(page, "Mute all kids").click();
    await expect.poll(() => hubCalls.some((call) => call.target === "MuteAll")).toBe(true);
  });
  await test.step("chat, roster, and call settings", async () => {
    await button(page, "Chat with everyone").click();
    const chat = page.getByRole("complementary", { name: "In-call messages" });
    await expect(button(page, "Send message")).toBeDisabled();
    await chat.getByRole("textbox", { name: "Message" }).fill("Class is ready.");
    await button(page, "Send message").click();
    await expect(chat.getByText("Class is ready.", { exact: true })).toBeVisible();
    await button(page, "Close panel").click();
    await button(page, "People").click();
    await page.getByRole("textbox", { name: "Search for people" }).fill("Missing person");
    await expect(page.getByText(/No one matches/)).toBeVisible();
    await button(page, "Close panel").click();
    for (const name of ["Settings", "Change layout", "Keyboard shortcuts"]) {
      await button(page, "More options").click();
      await page.getByRole("menuitem", { name, exact: true }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      if (name === "Change layout") {
        const gallery = page.getByRole("radio", { name: /^Gallery/ });
        await gallery.click();
        await expect(gallery).toBeChecked();
        await button(page, "9").click();
        await expect(button(page, "9")).toHaveAttribute("aria-pressed", "true");
      }
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
    }
  });
  await test.step("classroom activities and recording options", async () => {
    const interactive = button(page, "Interactive");
    if (await interactive.getAttribute("aria-pressed") === "false") await interactive.click();
    for (const name of ["Board", "Slides", "Quiz", "Stars", "People"]) {
      const tab = page.getByRole("tab", { name, exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel", { name, exact: true })).toBeVisible();
    }
    await interactive.click();
    await expect(page.getByRole("tab", { name: "Board", exact: true })).toBeHidden();
    await button(page, "Recording options").click();
    await expect(button(page, "Start recording")).toBeVisible();
    await page.keyboard.press("Escape");
  });

  await button(page, "Leave or end the class").click();
  await page.getByRole("button", { name: /^End the class/ }).click();
  await page.getByLabel("What was taught today").fill("Long vowel sounds");
  await button(page, "Completed").click();
  await button(page, "Save & end class").click();
  await expect(page).not.toHaveURL(/\/live\//);
  const completions = calls.filter((call) => call.path.endsWith(`/${sessionId}/complete`));
  expect(completions).toEqual([{
    method: "POST", path: expect.stringContaining(`${tenant}/api/sessions/`),
    body: { summary: expect.stringContaining("Long vowel sounds") },
  }]);
});

test("parent signs in, joins, raises a hand and leaves without completing the class", async ({ page }) => {
  const { calls } = await classroomFixture(page, "Parent");
  await signIn(page, "parent");
  await page.goto(`${tenant}/parent/live/${sessionId}?engine=native`);
  await button(page, "Join now").click();
  await checkCallMedia(page, "browser-test", true);
  await checkIncomingMedia(page);
  await toggle(page, "Raise hand", "Lower hand");
  await expect(button(page, "Leave or end the class")).toHaveCount(0);
  await button(page, "Leave class").click();
  await page.getByRole("dialog", { name: "Leave the class?" }).getByRole("button", { name: "Leave", exact: true }).click();
  await expect(page).not.toHaveURL(/\/live\//);
  expect(calls.some((call) => call.path.endsWith("/complete"))).toBe(false);
});

test("a rejected join never opens the meeting controls", async ({ page }) => {
  const { calls } = await classroomFixture(page, "Parent", { joinStatus: 403 });
  await signIn(page, "parent");
  await page.goto(`${tenant}/parent/live/${sessionId}?engine=native`);
  await expect.poll(() => calls.some((call) => call.path.endsWith(`/${sessionId}/jitsi-join`))).toBe(true);
  await expect(page.getByRole("heading", { name: "This class isn't on your account" })).toBeVisible();
  await expect(button(page, "Join now")).toHaveCount(0);
});

for (const [label, options, rowName, startButton, room] of [
  ["scheduled demo", { type: "Demo" }, /Demo learner/, "Start Demo", "demo-browser-test"],
  ["in-progress regular class", { status: "InProgress" }, /Browser test class/, "Start Class", "browser-test"],
  ["carried-forward regular class", { status: "CarriedForward" }, /Browser test class/, "Start Class", "browser-test"],
  ["teacher no-show within the join window", { status: "TeacherNoShow" }, /Browser test class/, "Start Class", "browser-test"],
  ["student no-show within the join window", { status: "StudentNoShow" }, /Browser test class/, "Start Class", "browser-test"],
  ["auto-completed class within its scheduled time", { status: "Completed" }, /Browser test class/, "Start Class", "browser-test"],
] as const) {
  test(`teacher joins: ${label} camera and microphone`, async ({ page }) => {
    const { calls, hubCalls } = await classroomFixture(page, "Teacher", options);
    await signIn(page, "teacher");
    await page.goto(`${tenant}/teacher/classes`);
    await page.getByRole("row", { name: rowName }).getByRole("button", { name: startButton, exact: true }).click();
    await expect(page).toHaveURL(`${tenant}/teacher/live/${sessionId}`);
    await button(page, "Join now").click();
    await checkCallMedia(page, room, false, label === "scheduled demo" ? "Camera preview in the scheduled demo" : undefined);
    await checkIncomingMedia(page);
    await expect.poll(() => hubCalls.some((call) => call.target === "JoinSession" && call.arguments[0] === sessionId)).toBe(true);
    await button(page, "Leave or end the class").click();
    await page.getByRole("button", { name: /^Just leave for now/ }).click();
    await expect(page).not.toHaveURL(/\/live\//);
    expect(calls.some((call) => call.path.endsWith("/complete"))).toBe(false);
  });
}

for (const status of ["Cancelled", "Rescheduled"] as const) {
  test(`${status.toLowerCase()} class cannot be started from the schedule`, async ({ page }) => {
    await classroomFixture(page, "Teacher", { status });
    await signIn(page, "teacher");
    await page.goto(`${tenant}/teacher/classes`);
    const row = page.getByRole("row", { name: /Browser test class/ });
    await expect(row).toBeVisible();
    await expect(row.getByRole("button", { name: /Start Class|Start Demo/ })).toHaveCount(0);
  });
}

test("teacher starts a personal room from the dashboard and verifies camera and microphone", async ({ page }) => {
  const { calls, hubCalls } = await classroomFixture(page, "Teacher");
  await signIn(page, "teacher");
  await expect(button(page, "Start")).toBeVisible({ timeout: 25_000 });
  await button(page, "Start").click();
  await expect(page).toHaveURL(`${tenant}/meet/personal`);
  await button(page, "Join now").click();
  await checkCallMedia(page, personalRoom.roomId, false, "Camera preview in the personal meeting room");
  await checkIncomingMedia(page);
  await expect.poll(() => hubCalls.some((call) => call.target === "JoinSession" && call.arguments[0] === ownerId)).toBe(true);
  await button(page, "Leave or end the class").click();
  await page.getByRole("dialog").getByRole("button", { name: "Leave", exact: true }).click();
  await expect(page).not.toHaveURL(/\/meet\/personal/);
  expect(calls.some((call) => call.path.endsWith("/jitsi-join") || call.path.endsWith("/complete"))).toBe(false);
});

for (const { label, options, room, path, joinButton, startsMuted } of [
  { label: "a personal meeting invite", options: {}, room: personalRoom.roomId,
    path: `/join/personal/${ownerId}`, joinButton: "Join Room", startsMuted: false },
  { label: "a regular class guest link", options: {}, room: "browser-test",
    path: "/guest-join?token=qa-class", joinButton: "Join Class", startsMuted: true },
  { label: "a student-specific regular class link", options: { studentBound: true }, room: "browser-test",
    path: "/guest-join?token=qa-student", joinButton: "", startsMuted: true },
  { label: "a demo guest link", options: { type: "Demo" }, room: "demo-browser-test",
    path: "/guest-join?token=qa-demo", joinButton: "Join Class", startsMuted: false },
] as const) {
  test(`guest opens ${label} and verifies camera and microphone`, async ({ page }) => {
    const { calls } = await classroomFixture(page, "Parent", options);
    const url = new URL(`${tenant}${path}`, "http://test.invalid");
    url.searchParams.set("engine", "native");
    await page.goto(url.pathname + url.search);
    if (joinButton) {
      await expect(button(page, joinButton)).toBeDisabled();
      await page.getByLabel("Your name", { exact: true }).fill("Test Guest");
      await button(page, joinButton).click();
    }
    // The live-class route is the largest lazy chunk; allow for a cold dev-server compile before the pre-join screen appears.
    await button(page, "Join now").click({ timeout: 40_000 });
    await checkCallMedia(page, room, startsMuted);
    await checkIncomingMedia(page);
    await button(page, "Leave class").click();
    await page.getByRole("dialog").getByRole("button", { name: "Leave", exact: true }).click();
    await expect(page.getByText("You left the call", { exact: true })).toBeVisible();
    expect(calls.some((call) => call.path.endsWith("/api/auth/login"))).toBe(false);
  });
}
