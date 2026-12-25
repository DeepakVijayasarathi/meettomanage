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
  video: "on",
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
  const recordingParts = new Map<number, Buffer>();
  let recordingType = "video/webm";
  let recording: { parts: { partNumber: number; eTag: string }[]; durationSeconds: number } | undefined;
  const session = {
    id: sessionId, batchName: type === "Regular" ? "Browser test class" : null, teacherName: "Test Teacher",
    demoChildName: type === "Demo" ? "Demo learner" : null,
    type, status, meetingRoomId: type === "Demo" ? "demo-browser-test" : "browser-test",
    scheduledStartAtUtc: new Date(Date.now() - 60_000).toISOString(),
    scheduledEndAtUtc: new Date(Date.now() + 30 * 60_000).toISOString(),
  };
  await page.route(/\/e2e-recording\/\d+$/, (route) => {
    const part = Number(new URL(route.request().url()).pathname.split("/").at(-1));
    const body = route.request().postDataBuffer();
    if (!body?.length) return route.fulfill({ status: 400 });
    recordingParts.set(part, body);
    return route.fulfill({ status: 200, headers: { ETag: `"recorded-part-${part}"` } });
  });
  await page.route("**/e2e-recording/playback", (route) => {
    if (!recording) return route.fulfill({ status: 404 });
    const body = Buffer.concat(recording.parts.map(({ partNumber }) => recordingParts.get(partNumber)!));
    return route.fulfill({ contentType: recordingType, body });
  });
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
    const uploadPath = `/api/sessions/${sessionId}/recordings/uploads`;
    if (path.endsWith(uploadPath)) {
      recordingType = request.postDataJSON().contentType;
      return route.fulfill({ json: { key: "qa-recording", uploadId: "qa-upload", partSizeBytes: 5 * 1024 * 1024 } });
    }
    if (path.endsWith(uploadPath + "/parts")) {
      const { partNumbers } = request.postDataJSON();
      return route.fulfill({ json: partNumbers.map((partNumber: number) => ({
        partNumber, url: new URL(`/e2e-recording/${partNumber}`, request.url()).href,
      })) });
    }
    if (path.endsWith(uploadPath + "/complete")) {
      const body = request.postDataJSON() as NonNullable<typeof recording>;
      if (!body.parts?.length || body.parts.some(({ partNumber, eTag }) =>
        !recordingParts.has(partNumber) || eTag !== `"recorded-part-${partNumber}"`)) {
        return route.fulfill({ status: 400, json: { detail: "Uploaded parts do not match the finalization request." } });
      }
      recording = body;
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith("/api/sessions/mine/recordings")) {
      const items = recording ? [{
        id: "qa-recording", classSessionId: sessionId,
        storageUrl: new URL("/e2e-recording/playback", request.url()).href,
        durationSeconds: recording.durationSeconds, expiresAtUtc: null, createdAtUtc: session.scheduledStartAtUtc,
        batchName: session.batchName, sessionType: type, teacherName: session.teacherName,
        scheduledStartAtUtc: session.scheduledStartAtUtc,
      }] : [];
      return route.fulfill({ json: { items, totalCount: items.length, page: 1, pageSize: 24 } });
    }
    if (path.endsWith("/api/resources/mine/folders")) {
      return route.fulfill({ json: [{ id: "f1", name: "Level A", parentFolderId: null }, { id: "f2", name: "Abacus", parentFolderId: "f1" }] });
    }
    if (path.endsWith("/api/resources/mine")) {
      return route.fulfill({ json: [
        { id: "r-pdf", title: "Phonics sheet.pdf", type: "Worksheet", mimeType: "application/pdf", folderId: null, batchName: "Browser test class", createdAtUtc: session.scheduledStartAtUtc },
        { id: "r-pptx", title: "Abacus deck.pptx", type: "Other", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", folderId: "f2", batchName: "Browser test class", createdAtUtc: session.scheduledStartAtUtc },
      ] });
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

async function captureClassRecording(page: Page) {
  return test.step("Capture real video in Chromium and save the recording", async () => {
    const options = button(page, "Recording options");
    await options.click();
    await page.getByRole("radio", { name: /^On this computer/ }).click();
    await button(page, "Start recording").click();
    const active = page.getByRole("button", { name: "Recording on this computer. Recording options", exact: true });
    await expect(active).toContainText(/0:0[2-9]/);
    const stop = button(page, "Stop");
    if (!(await stop.isVisible())) await active.click();
    const stoppedAt = Date.now();
    await stop.click();
    if (!(await page.getByText(/last recording was saved/i).isVisible())) {
      await expect(options).toBeVisible();
      if ((await options.getAttribute("aria-expanded")) !== "true") await options.click();
    }
    await expect(page.getByText(/last recording was saved/i)).toBeVisible();
    await page.keyboard.press("Escape");
    return stoppedAt;
  });
}

async function verifyClassRecording(page: Page, stoppedAt: number) {
  await test.step("Replay the saved class on screen within three minutes", async () => {
    const maxWait = 180_000;
    const remaining = () => Math.max(1, maxWait - (Date.now() - stoppedAt));
    await page.goto(`${tenant}/teacher/recordings`);
    const watch = button(page, "Watch");
    await expect(watch).toBeVisible({ timeout: remaining() });
    await watch.click();
    const player = page.getByRole("dialog");
    const video = player.locator("video");
    await expect(video).toBeVisible();
    await player.getByRole("button", { name: "Play", exact: true }).first().click();
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) =>
      element.videoWidth > 0 && element.videoHeight > 0 && element.currentTime > 0
      && element.getVideoPlaybackQuality().totalVideoFrames > 0), { timeout: remaining() }).toBe(true);
    const playbackDelay = Date.now() - stoppedAt;
    expect(playbackDelay).toBeLessThanOrEqual(maxWait);
    await test.info().attach("Recording turnaround", {
      body: `Stop to first playback frame: ${(playbackDelay / 1000).toFixed(1)} seconds. Limit: 180 seconds.`,
      contentType: "text/plain",
    });
    await test.info().attach("Recorded class playback", { body: await page.screenshot(), contentType: "image/png" });
    const recording = await video.evaluate(async (element: HTMLVideoElement) => {
      const response = await fetch(element.currentSrc);
      return {
        bytes: Array.from(new Uint8Array(await response.arrayBuffer())),
        type: response.headers.get("Content-Type") ?? "video/webm",
      };
    });
    await test.info().attach("Saved classroom recording", { body: Buffer.from(recording.bytes), contentType: recording.type });
  });
}

test("teacher signs in, starts a scheduled class, uses meeting controls and completes it", async ({ page }) => {
  test.setTimeout(230_000);
  const { calls, hubCalls } = await classroomFixture(page, "Teacher");
  await signIn(page, "teacher");
  await page.goto(`${tenant}/teacher/classes`);
  const row = page.getByRole("row", { name: /Browser test class/ });
  const start = row.getByRole("button", { name: "Start Class", exact: true });
  await expect(start).toBeVisible({ timeout: 40_000 });
  await start.click();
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

  const stoppedAt = await captureClassRecording(page);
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
  await verifyClassRecording(page, stoppedAt);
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
  ["in-progress regular class", { status: "InProgress" }, /Browser test class/, "Rejoin", "browser-test"],
  ["carried-forward regular class", { status: "CarriedForward" }, /Browser test class/, "Start Class", "browser-test"],
  ["teacher no-show within the join window", { status: "TeacherNoShow" }, /Browser test class/, "Start Class", "browser-test"],
  ["student no-show within the join window", { status: "StudentNoShow" }, /Browser test class/, "Start Class", "browser-test"],
  ["auto-completed class within its scheduled time", { status: "Completed" }, /Browser test class/, "Rejoin", "browser-test"],
] as const) {
  test(`teacher joins: ${label} camera and microphone`, async ({ page }) => {
    test.setTimeout(230_000);
    const { calls, hubCalls } = await classroomFixture(page, "Teacher", options);
    await signIn(page, "teacher");
    await page.goto(`${tenant}/teacher/classes`);
    const start = page.getByRole("row", { name: rowName }).getByRole("button", { name: startButton, exact: true });
    await expect(start).toBeVisible({ timeout: 40_000 });
    await start.click();
    await expect(page).toHaveURL(`${tenant}/teacher/live/${sessionId}`);
    // The live-class route is the largest lazy chunk; allow for a cold dev-server compile before the pre-join screen appears.
    await button(page, "Join now").click({ timeout: 40_000 });
    await checkCallMedia(page, room, false, label === "scheduled demo" ? "Camera preview in the scheduled demo" : undefined);
    await checkIncomingMedia(page);
    await expect.poll(() => hubCalls.some((call) => call.target === "JoinSession" && call.arguments[0] === sessionId)).toBe(true);
    const stoppedAt = await captureClassRecording(page);
    await button(page, "Leave or end the class").click();
    await page.getByRole("button", { name: /^Just leave for now/ }).click();
    await expect(page).not.toHaveURL(/\/live\//);
    expect(calls.some((call) => call.path.endsWith(`/api/sessions/${sessionId}/complete`))).toBe(false);
    await verifyClassRecording(page, stoppedAt);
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
    await button(page, "Join now").click();
    await checkCallMedia(page, room, startsMuted);
    await checkIncomingMedia(page);
    await button(page, "Leave class").click();
    await page.getByRole("dialog").getByRole("button", { name: "Leave", exact: true }).click();
    await expect(page.getByText("You left the call", { exact: true })).toBeVisible();
    expect(calls.some((call) => call.path.endsWith("/api/auth/login"))).toBe(false);
  });
}

test("teacher browses Resources folders in Slides, opens a deck in a new view-only tab and annotates it", async ({ page }) => {
  test.setTimeout(180_000);
  await classroomFixture(page, "Teacher");
  // The new tab is a separate page: serve it the same sign-in and the files.
  await page.context().route(api, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/api/auth/me")) {
      return route.fulfill({ json: {
        tenantCode: "academy-one", accessToken: "classroom-test-token", expiresAtUtc: "2099-01-01T00:00:00Z",
        user: { id: ownerId, firstName: "Test", lastName: "Teacher", fullName: "Test Teacher", email: "classroom@example.test", role: "Teacher", status: "Active", timeZoneId: "UTC" },
        permissions: [], defaultRoute: "/teacher",
      } });
    }
    if (path.endsWith("/r-pptx/mine/download")) return route.fulfill({ contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", body: readFileSync(new URL("./fixtures/sample.pptx", import.meta.url)) });
    if (path.endsWith("/r-pdf/mine/download")) return route.fulfill({ contentType: "application/pdf", body: readFileSync(new URL("./fixtures/sample.pdf", import.meta.url)) });
    return route.fulfill({ json: [] });
  });
  await signIn(page, "teacher");
  await page.goto(`${tenant}/teacher/classes`);
  await button(page, "Start Class").click();
  await button(page, "Join now").click();
  await button(page, "Interactive").click();
  await page.getByRole("tab", { name: "Slides", exact: true }).click();
  await page.getByRole("button", { name: "Resources" }).click();

  const dialog = page.getByRole("dialog", { name: /Content & Resources/ });
  // Folders and files are browsable like Content & Resources; no "show in Slides" shortcut remains.
  await expect(dialog.getByRole("button", { name: /Level A/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Phonics sheet\.pdf/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Show in Slides" })).toHaveCount(0);
  await dialog.getByRole("button", { name: /Level A/ }).click();
  await dialog.getByRole("button", { name: /Abacus/ }).click();
  const [viewer] = await Promise.all([
    page.waitForEvent("popup"),
    dialog.getByRole("button", { name: /Abacus deck\.pptx/ }).click(),
  ]);
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("tab", { name: "Slides", exact: true })).toHaveAttribute("aria-selected", "true");

  // The new tab shows the deck (rendered in the browser), with page controls and the pen.
  await expect(viewer).toHaveURL(/\/resource-viewer\/r-pptx/);
  await expect(viewer.getByRole("img", { name: /Abacus deck\.pptx, slide 1/ })).toBeVisible({ timeout: 20_000 });
  await expect(viewer.getByText(/1\s*\/\s*3/)).toBeVisible();
  await expect(viewer.getByText("Abacus slide 1")).toBeVisible();
  await expect(viewer.getByRole("button", { name: /download|print/i })).toHaveCount(0);
  // The first click on the file goes full screen; drawing starts after that.
  await viewer.getByRole("button", { name: "Click anywhere for full screen" }).click();
  await viewer.getByRole("button", { name: "Pen" }).click();
  const ink = viewer.locator("canvas").last();
  const box = (await ink.boundingBox())!;
  await viewer.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.7);
  await viewer.mouse.down();
  await viewer.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.8, { steps: 8 });
  await viewer.mouse.up();
  const inkPixels = () => ink.evaluate((c: HTMLCanvasElement) => { const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; });
  expect(await inkPixels()).toBeGreaterThan(100);
  await viewer.getByRole("button", { name: "Next page" }).click();
  await expect(viewer.getByText("Abacus slide 2")).toBeVisible();
  expect(await inkPixels()).toBe(0);
});
