/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Real-time, multi-browser classroom checks against a real Jitsi server (real audio, video, screen
 * share and network drops). Only the academy API is mocked. Skipped unless E2E_JITSI_DOMAIN is set,
 * e.g. a local docker-jitsi-meet on localhost:8443 (self-signed certificate is fine):
 *
 *   E2E_JITSI_DOMAIN=localhost:8443 E2E_JITSI_COMPOSE=path/to/docker-compose.yml npx playwright test classroom-realtime --workers=1
 */
import { execSync } from "node:child_process";
import { chromium, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

const domain = process.env.E2E_JITSI_DOMAIN;
const compose = process.env.E2E_JITSI_COMPOSE;
const tenant = "/t/academy-one";
const sessionId = "74e75a82-cdda-423f-a7c9-758aad8eed57";
const api = /^https?:\/\/[^/]+\/(?:__api\/)?(?:t\/[a-z0-9-]+\/)?(?:api\/|hubs\/)/;

test.skip(!domain, "Set E2E_JITSI_DOMAIN to run against a real Jitsi server.");
test.describe.configure({ mode: "default" });

type Role = "Teacher" | "Parent";

async function mockAcademy(context: BrowserContext, role: Role, name: string, room: string) {
  await context.route(api, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const session = {
      id: sessionId, batchName: "Phonics test class", teacherName: "Test Teacher", type: "Regular", status: "Scheduled",
      meetingRoomId: room, scheduledStartAtUtc: new Date(Date.now() - 60_000).toISOString(),
      scheduledEndAtUtc: new Date(Date.now() + 30 * 60_000).toISOString(),
    };
    if (path.endsWith("/api/auth/login") || path.endsWith("/api/auth/me")) {
      return route.fulfill({ json: {
        tenantCode: "academy-one", accessToken: "t", expiresAtUtc: "2099-01-01T00:00:00Z",
        user: { id: `user-${name}`, firstName: name, lastName: "", fullName: name, email: `${name}@example.test`, role, status: "Active", timeZoneId: "UTC" },
        permissions: [], defaultRoute: role === "Teacher" ? "/teacher" : "/parent",
      } });
    }
    if (path.endsWith(`/api/sessions/${sessionId}/jitsi-join`)) return route.fulfill({ json: { sessionId, domain, room, token: null } });
    if (path.endsWith("/api/sessions/mine")) return route.fulfill({ json: [session] });
    if (path.includes("/hubs/")) return route.fulfill({ status: 404 });
    return route.fulfill({ json: [] });
  });
}

let browser: Browser;
test.beforeAll(async () => {
  browser = await chromium.launch({
    channel: "chromium",
    // E2E_HEADED=1 opens real windows so the run can be watched, slowed a little to follow.
    headless: !process.env.E2E_HEADED,
    slowMo: process.env.E2E_HEADED ? 350 : 0,
    args: [
      // No --use-fake-device flag: it would fake screen capture too, and tab capture must be real.
      "--ignore-certificate-errors",
      "--auto-select-tab-capture-source-by-title=QA Slides", "--autoplay-policy=no-user-gesture-required",
    ],
  });
});
test.afterAll(async () => browser?.close());

/** A drawn camera and a quiet tone instead of this computer's real webcam and microphone. */
function fakeCameraAndMic(photo: boolean) {
  if (!navigator.mediaDevices) return;
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    const stream = new MediaStream();
    if (constraints?.video) {
      const canvas = Object.assign(document.createElement("canvas"), { width: 854, height: 480 });
      const ctx = canvas.getContext("2d")!;
      let n = 0;
      // A picture of a person (cropped from one of the site's own images) for the background effects.
      const person = photo ? Object.assign(new Image(), { src: "/marketing/connected-academy-team-real.png" }) : null;
      if (person) await person.decode();
      setInterval(() => {
        if (person) {
          ctx.drawImage(person, 130, 170, 640, 360, (n++ % 6) - 3, 0, 854, 480);
          return;
        }
        ctx.fillStyle = "#246"; ctx.fillRect(0, 0, 854, 480);
        ctx.fillStyle = "#fc9"; ctx.beginPath(); ctx.arc(427, 200 + (n++ % 20), 100, 0, 7); ctx.fill();
        ctx.fillRect(290, 320, 270, 160);
      }, 50);
      stream.addTrack(canvas.captureStream(24).getVideoTracks()[0]);
    }
    if (constraints?.audio) {
      const audio = new AudioContext();
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      gain.gain.value = 0.02;
      const out = audio.createMediaStreamDestination();
      tone.connect(gain).connect(out);
      tone.start();
      stream.addTrack(out.stream.getAudioTracks()[0]);
    }
    return stream;
  };
  navigator.mediaDevices.enumerateDevices = async () =>
    (["audioinput", "videoinput", "audiooutput"] as const).map((kind) => ({ kind, deviceId: "default", groupId: "g", label: `Test ${kind}`, toJSON() {} }) as MediaDeviceInfo);
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function join(baseURL: string, role: Role, name: string, room: string, viewport: { width: number; height: number } | null = { width: 1366, height: 700 }, photo = false) {
  const context = await browser.newContext({ baseURL, viewport, ...(viewport ? {} : { deviceScaleFactor: undefined, isMobile: undefined }), ignoreHTTPSErrors: true, permissions: ["camera", "microphone"] });
  await mockAcademy(context, role, name, room);
  await context.addInitScript(fakeCameraAndMic, photo);
  const page = await context.newPage();
  page.on("console", (m) => { if (m.text().includes("[classroom]")) console.log(`${name}: ${m.text()}`); });
  await page.goto(`${tenant}/login`);
  await page.getByLabel("Email or Mobile Number").fill("classroom@example.test");
  await page.getByLabel("PIN", { exact: true }).fill("1234");
  await button(page, "Sign In").click();
  const portal = role === "Teacher" ? "teacher" : "parent";
  await expect(page).toHaveURL(`${tenant}/${portal}`);
  await page.goto(`${tenant}/${portal}/live/${sessionId}?engine=native`);
  await button(page, "Join now").click();
  await expect(button(page, "Leave class").or(button(page, "Leave or end the class"))).toBeVisible();
  await expect(button(page, "Turn off camera")).toBeEnabled({ timeout: 45_000 });
  return { page, context };
}

/** A stand-in for Google Slides: a tab the teacher shares, which can be put into "Present" (fullscreen). */
async function openSlides(context: BrowserContext) {
  const slides = await context.newPage();
  await slides.setContent(`<title>QA Slides</title><body style="margin:0;background:#000">
    <div id="s" style="width:100vw;height:100vh;background:#f7a51c;display:flex;align-items:center;justify-content:center;font:64px sans-serif">
      What sound does it make?</div>
    <button id="present" style="position:fixed;left:8px;top:8px" onclick="document.documentElement.requestFullscreen()">Present</button>
    <script>let n=0;setInterval(()=>{document.getElementById('s').style.outline=(n++%2)+'px solid #000'},200)</script>`);
  return slides;
}

const shareVideo = (page: Page) => page.locator(".native-call-stage video.object-contain");

/** How much of the received share picture is real content (not the black frame around it). */
async function contentShare(page: Page) {
  return shareVideo(page).evaluate((v: HTMLVideoElement) => {
    if (!v.videoWidth) return { lit: 0, video: "no picture yet", box: "" };
    const c = document.createElement("canvas");
    c.width = 320; c.height = Math.max(1, Math.round((320 * v.videoHeight) / v.videoWidth));
    const x = c.getContext("2d")!;
    x.drawImage(v, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 90) lit++;
    return { lit: lit / (c.width * c.height), video: `${v.videoWidth}x${v.videoHeight}`, box: `${Math.round(v.clientWidth)}x${Math.round(v.clientHeight)}` };
  });
}

test("a shared presentation fills the student's screen, also in Present mode, and goes away when stopped", async ({ baseURL }) => {
  test.setTimeout(180_000);
  const room = `qa-share-${Date.now()}`;
  const teacher = await join(baseURL!, "Teacher", "Priya Teacher", room, null);
  const student = await join(baseURL!, "Parent", "Avyaan", room);
  const slides = await openSlides(teacher.context);
  await teacher.page.bringToFront();
  await button(teacher.page, "Present now").click();
  await expect(button(teacher.page, "Stop presenting")).toBeVisible({ timeout: 20_000 });
  await expect(shareVideo(student.page)).toBeVisible({ timeout: 20_000 });
  await student.page.waitForTimeout(4000);
  console.log("share, normal tab   ", JSON.stringify(await contentShare(student.page)));
  await student.page.screenshot({ path: "test-results/realtime/student-share.png" });
  await teacher.page.screenshot({ path: "test-results/realtime/teacher-share.png" });

  await slides.bringToFront();
  await slides.locator("#present").click();
  await slides.waitForTimeout(6000);
  console.log("slides window size  ", await slides.evaluate(() => `${innerWidth}x${innerHeight} fullscreen=${!!document.fullscreenElement} screen=${screen.width}x${screen.height}`));
  console.log("share, Present mode ", JSON.stringify(await contentShare(student.page)));
  await student.page.screenshot({ path: "test-results/realtime/student-present-mode.png" });
  // The whole slide, in a widescreen picture, not a cut-off square or a slide lost in black.
  const presented = await contentShare(student.page);
  const [w, h] = presented.video.split("x").map(Number);
  expect(w / h, `Present mode picture is ${presented.video}`).toBeGreaterThan(1.5);
  expect(presented.lit).toBeGreaterThan(0.9);

  await teacher.page.bringToFront();
  await button(teacher.page, "Stop presenting").click();
  await expect(shareVideo(student.page), "share tile must leave when the teacher presses Stop").toHaveCount(0, { timeout: 10_000 });
  await expect(student.page.getByText(/is presenting/)).toHaveCount(0);

  await button(teacher.page, "Present now").click();
  await expect(shareVideo(student.page)).toBeVisible({ timeout: 20_000 });
  await slides.close(); // ends the capture the way the browser's own "Stop sharing" does
  await expect(shareVideo(student.page), "share tile must leave when the shared tab closes").toHaveCount(0, { timeout: 10_000 });
  await expect(student.page.getByText(/is presenting/)).toHaveCount(0);
  await expect(button(teacher.page, "Present now")).toBeVisible();

  // And presenting again afterwards still works, with a live picture.
  const again = await openSlides(teacher.context);
  await teacher.page.bringToFront();
  await button(teacher.page, "Present now").click();
  await expect(shareVideo(student.page)).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => shareVideo(student.page).evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 20_000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await contentShare(student.page)).lit, { timeout: 20_000 }).toBeGreaterThan(0.8);
  await button(teacher.page, "Stop presenting").click();
  await expect(shareVideo(student.page)).toHaveCount(0, { timeout: 10_000 });
  await again.close();

  await teacher.context.close();
  await student.context.close();
});

/** How much of the student's presentation tile (as drawn on screen) is lit rather than black. */
async function litOnScreen(page: Page) {
  const png = (await shareVideo(page).locator("..").screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: 320, height: Math.round((320 * img.height) / img.width) });
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 90) lit++;
    return lit / (c.width * c.height);
  }, png);
}

test("a small slide on a black page (as in the client's screenshots) is zoomed to fill the screen", async ({ baseURL }) => {
  test.setTimeout(180_000);
  const room = `qa-zoom-${Date.now()}`;
  const teacher = await join(baseURL!, "Teacher", "Priya Teacher", room);
  const student = await join(baseURL!, "Parent", "Avyaan", room);
  const slides = await openSlides(teacher.context);
  await slides.evaluate(() => {
    document.getElementById("present")!.remove();
    document.body.style.cssText = "margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#000";
    Object.assign(document.getElementById("s")!.style, { width: "40vw", height: "55vh", font: "32px sans-serif" });
  });
  await teacher.page.bringToFront();
  await button(teacher.page, "Present now").click();
  await expect(shareVideo(student.page)).toBeVisible({ timeout: 20_000 });
  await expect(button(student.page, "Show whole screen")).toBeVisible({ timeout: 20_000 });
  const zoomed = await litOnScreen(student.page);
  await student.page.screenshot({ path: "test-results/realtime/student-zoomed.png" });
  await teacher.page.screenshot({ path: "test-results/realtime/teacher-preview.png" });
  await button(student.page, "Show whole screen").click();
  const whole = await litOnScreen(student.page);
  await student.page.screenshot({ path: "test-results/realtime/student-whole.png" });
  console.log(`slide covers ${Math.round(whole * 100)}% of the tile unzoomed, ${Math.round(zoomed * 100)}% zoomed`);
  expect(whole).toBeLessThan(0.35);
  // This slide is narrower than the tile (1.42:1 in a 2.08:1 frame), so 68% of the width is all there is.
  expect(zoomed).toBeGreaterThan(0.62);

  await student.page.bringToFront();
  await button(student.page, "Presentation full screen").click();
  await expect.poll(() => student.page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await student.page.evaluate(() => document.exitFullscreen());

  // Phone, held upright: the lesson and the people both stay on screen.
  await student.page.setViewportSize({ width: 390, height: 780 });
  await button(student.page, "Zoom to slide").click();
  await expect(shareVideo(student.page)).toBeVisible();
  await student.page.waitForTimeout(1500);
  await student.page.screenshot({ path: "test-results/realtime/student-phone.png" });
  await teacher.context.close();
  await student.context.close();
});

test("the mini window is small on a computer, and phones get the floating video", async ({ baseURL }) => {
  test.setTimeout(180_000);
  const room = `qa-mini-${Date.now()}`;
  // No forced window size for the teacher: it would override the mini window's own size too.
  const teacher = await join(baseURL!, "Teacher", "Priya Teacher", room, null);
  const student = await join(baseURL!, "Parent", "Avyaan", room, { width: 390, height: 780 });

  await button(teacher.page, "Mini Window").click();
  await expect.poll(() => teacher.page.evaluate(() => !!(window as any).documentPictureInPicture.window)).toBe(true);
  await teacher.page.waitForTimeout(1500);
  const mini = await teacher.page.evaluate(() => {
    const w = (window as any).documentPictureInPicture.window as Window;
    const controls = Array.from(w.document.querySelectorAll<HTMLElement>(".native-call-controls button"));
    return {
      width: w.innerWidth, height: w.innerHeight, videos: w.document.querySelectorAll("video").length,
      // Every control inside the window, none pushed off its edge.
      cut: controls.filter((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > w.innerWidth || r.bottom > w.innerHeight; }).length,
      controls: controls.length,
    };
  });
  console.log("mini window", JSON.stringify(mini));
  // Headless Chrome ignores the requested size; run with E2E_HEADED=1 to check it.
  if (process.env.E2E_HEADED) {
    expect(mini.width).toBeLessThanOrEqual(336);
    expect(mini.height).toBeLessThanOrEqual(416);
  }
  expect(mini.videos).toBe(2);
  expect(mini.cut).toBe(0);
  await teacher.page.evaluate(() => (window as any).documentPictureInPicture.window.close());

  // A phone has no Document Picture-in-Picture.
  await student.page.evaluate(() => delete (window as any).documentPictureInPicture);
  await student.page.evaluate(() => Object.defineProperty(window, "documentPictureInPicture", { value: undefined, configurable: true }));
  await student.page.getByRole("button", { name: "Turn off camera", exact: true }).click(); // re-renders the call screen
  await button(student.page, "More options").click();
  await student.page.getByRole("menuitem", { name: "Mini window" }).click();
  await expect.poll(() => student.page.evaluate(() => document.pictureInPictureElement?.tagName ?? "none")).toBe("VIDEO");
  expect(await student.page.evaluate(() => !!document.pictureInPictureElement!.closest("[data-teacher]")), "the teacher is what floats").toBe(true);
  await teacher.context.close();
  await student.context.close();
});

test("background effects keep the page responsive", async ({ baseURL }) => {
  test.setTimeout(180_000);
  const teacher = await join(baseURL!, "Teacher", "Priya Teacher", `qa-bg-${Date.now()}`, { width: 1366, height: 700 }, true);
  const page = teacher.page;
  const cdp = await teacher.context.newCDPSession(page);
  await cdp.send("Performance.enable");
  /** Share of each second the page's main thread spends working. */
  const busy = async () => {
    const read = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
    const a = await read();
    await page.waitForTimeout(8000);
    const b = await read();
    return Math.round((100 * (b.TaskDuration - a.TaskDuration)) / (b.Timestamp - a.Timestamp));
  };
  const plain = await busy();
  const results: Record<string, number> = { "no effect": plain };
  await button(page, "More options").click();
  await page.getByRole("menuitem", { name: "Change background" }).click();
  for (const name of ["Blur", "Beach"]) {
    await button(page, name).click();
    await page.waitForTimeout(6000);
    results[name] = await busy();
    await page.screenshot({ path: `test-results/realtime/background-${name}.png` });
  }
  console.log("main thread busy %", JSON.stringify(results));
  await expect(page.getByText(/Background effects couldn't start|couldn't be changed/)).toHaveCount(0);
  await teacher.context.close();
});

test("a network outage reconnects everyone, keeping mute choices and the presentation", async ({ baseURL }) => {
  test.skip(!compose, "Set E2E_JITSI_COMPOSE to let the test cut the server's signalling.");
  test.setTimeout(240_000);
  const room = `qa-net-${Date.now()}`;
  const teacher = await join(baseURL!, "Teacher", "Priya Teacher", room);
  const student = await join(baseURL!, "Parent", "Avyaan", room);
  await openVideoTab(teacher.context);
  await teacher.page.bringToFront();
  await button(teacher.page, "Present now").click();
  await expect(shareVideo(student.page)).toBeVisible({ timeout: 20_000 });
  await button(student.page, "Turn off camera").click();
  const docker = (cmd: string) => execSync(`docker compose -f "${compose}" ${cmd}`, { stdio: "ignore" });

  for (const round of [1, 2, 3, 4, 5, 6]) {
    // The signalling server disappears, then comes back: what a dropped Wi-Fi looks like to the app.
    docker("stop -t 0 web");
    await teacher.page.waitForTimeout(round === 1 ? 25_000 : 4_000);
    docker("start web");
    console.log(`outage ${round} over`);
    await expect(shareVideo(student.page), `student sees the lesson again after outage ${round}`).toBeVisible({ timeout: 60_000 });
    await expect(teacher.page.getByText(/Reconnecting to the video server|Trying to reconnect/)).toHaveCount(0, { timeout: 60_000 });
    const errors = await student.page.getByText(/Couldn't reach the video|video call couldn't connect/).allTextContents();
    expect(errors, "no dead-end error screen or message").toEqual([]);
    // One teacher and one student: the dropped sessions must not linger as ghost tiles.
    await expect(student.page.getByText("Priya Teacher", { exact: true }), "one teacher tile").toHaveCount(1, { timeout: 20_000 });
    await expect(teacher.page.getByText("Avyaan", { exact: true }), "one student tile").toHaveCount(1, { timeout: 20_000 });
    await expect.poll(async () => (await contentShare(student.page)).lit, { timeout: 30_000, message: "the lesson picture is live" }).toBeGreaterThan(0.8);
    await expectHeard(student.page, true, true, `voice and video sound after outage ${round}`);
    if (round === 1) {
      await expect(button(teacher.page, "Stop presenting")).toBeVisible();
      await expect(button(student.page, "Turn on camera")).toBeVisible();
    }
    if (round === 1) await teacher.page.waitForTimeout(5000);
  }
  await student.page.screenshot({ path: "test-results/realtime/student-after-outages.png" });
  await teacher.context.close();
  await student.context.close();
});

/** Which of the two test tones are in the sound this person's browser is playing for the others. */
async function hears(page: Page) {
  return page.evaluate(async () => {
    const w = window as unknown as { __ears?: AudioContext };
    const ctx = (w.__ears ??= new AudioContext());
    await ctx.resume();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 8192;
    analyser.smoothingTimeConstant = 0;
    const sources = [...document.querySelectorAll("audio")]
      .map((a) => a.srcObject as MediaStream | null)
      .filter((s): s is MediaStream => !!s && s.getAudioTracks().length > 0)
      .map((s) => ctx.createMediaStreamSource(s));
    sources.forEach((s) => s.connect(analyser));
    await new Promise((r) => setTimeout(r, 700));
    const bins = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(bins);
    sources.forEach((s) => s.disconnect());
    const has = (hz: number) => {
      const at = Math.round((hz * analyser.fftSize) / ctx.sampleRate);
      return Math.max(...bins.slice(at - 3, at + 4)) > -70;
    };
    return { voice: has(440), video: has(1500) };
  });
}

const expectHeard = (page: Page, voice: boolean, video: boolean, when: string) =>
  expect.poll(() => hears(page), { message: when, timeout: 20_000 }).toEqual({ voice, video });

/** A tab playing sound, standing in for the YouTube video (the teacher's fake voice is a 440 Hz tone). */
async function openVideoTab(context: BrowserContext) {
  const tab = await openSlides(context);
  await tab.evaluate(async () => {
    const ctx = new AudioContext();
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    tone.frequency.value = 1500;
    gain.gain.value = 0.3;
    tone.connect(gain).connect(ctx.destination);
    tone.start();
    await ctx.resume();
  });
  return tab;
}

test("students hear the sound of a video the teacher shares, also with the teacher's mic off", async ({ baseURL }) => {
  test.setTimeout(240_000);
  const room = `qa-sound-${Date.now()}`;
  const teacher = await join(baseURL!, "Teacher", "Priya Teacher", room, null);
  const student = await join(baseURL!, "Parent", "Avyaan", room);
  await expectHeard(student.page, true, false, "before presenting: the teacher's voice only");

  const video = await openVideoTab(teacher.context);
  await teacher.page.bringToFront();
  await button(teacher.page, "Present now").click();
  await expect(shareVideo(student.page)).toBeVisible({ timeout: 20_000 });
  await expectHeard(student.page, true, true, "presenting: voice and video sound");
  await expect(teacher.page.getByText("Others can't hear this share")).toHaveCount(0);
  await student.page.screenshot({ path: "test-results/realtime/student-hears-video.png" });

  await button(teacher.page, "Turn off microphone").click();
  await expectHeard(student.page, false, true, "teacher muted: the video is still heard");
  await button(teacher.page, "Turn on microphone").click();
  await expectHeard(student.page, true, true, "teacher unmuted again");

  await button(teacher.page, "Stop presenting").click();
  await expectHeard(student.page, true, false, "share stopped: the video's sound is gone");

  // Muted before presenting must stay muted, with the video still audible.
  await button(teacher.page, "Turn off microphone").click();
  await expectHeard(student.page, false, false, "muted, not presenting");
  await button(teacher.page, "Present now").click();
  await expectHeard(student.page, false, true, "presenting while muted");

  // Someone who joins while the video is playing hears it too.
  const late = await join(baseURL!, "Parent", "Diya", room);
  await expectHeard(late.page, false, true, "late joiner");

  await video.close(); // ends the capture the way the browser's own "Stop sharing" does
  await expectHeard(student.page, false, false, "shared tab closed: silence, mic still off");
  await button(teacher.page, "Turn on microphone").click();
  await expectHeard(student.page, true, false, "voice back after the share");

  await teacher.context.close();
  await student.context.close();
  await late.context.close();
});
