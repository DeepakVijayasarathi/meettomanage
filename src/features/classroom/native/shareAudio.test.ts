import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeJitsiApi } from "./NativeJitsiApi";
import { createFakeLib, FakeTrack, type FakeLib } from "./fakeLibJitsi";
import { ShareAudioEffect } from "./shareAudio";

// jsdom has no Web Audio; the effect itself is checked with real sound in e2e/classroom-realtime.
vi.mock("./shareAudio", () => ({ ShareAudioEffect: vi.fn() }));

const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };

/** The fake library, sharing a tab the way Chrome does with "Share tab audio": video and sound. */
function setup({ sound = true, mic = true } = {}) {
  const fake: FakeLib = createFakeLib({ deny: mic ? [] : ["audio"] });
  const effects: [string, boolean][] = [];
  const shared: FakeTrack[] = [];
  const make = fake.createLocalTracks.bind(fake);
  fake.createLocalTracks = async (opts) => {
    const tracks = (await make(opts)) as unknown as FakeTrack[];
    const desktop = (opts.devices as string[]).includes("desktop");
    if (desktop && sound) {
      const audio = Object.assign(new FakeTrack("audio", "local", true), { getTrack: () => ({}) });
      shared.push(audio);
      tracks.push(audio);
    }
    if (!desktop) {
      for (const t of tracks.filter((x) => x.getType() === "audio")) {
        Object.assign(t, { setEffect: async (e: unknown) => void effects.push([t.getSourceName(), Boolean(e)]) });
      }
    }
    return tracks as never;
  };
  window.JitsiMeetJS = fake;
  window.config = { hosts: { domain: "meet.test", muc: "conference.meet.test" } };
  return { fake, effects, shared };
}

async function start(fake: FakeLib) {
  const api = await NativeJitsiApi.create("meet.test", { roomName: "room" });
  api.join();
  await flush();
  return { api, conf: fake.lastConference!, me: () => api.getSnapshot().participants.find((p) => p.isLocal)! };
}

const present = async (api: NativeJitsiApi) => { api.executeCommand("toggleShareScreen"); await flush(); };

describe("sound of a shared tab", () => {
  beforeEach(() => vi.mocked(ShareAudioEffect).mockClear());
  afterEach(() => { delete window.JitsiMeetJS; delete window.config; });

  it("is mixed into the mic, and taken out when the share stops", async () => {
    const { fake, effects, shared } = setup();
    const { api, me } = await start(fake);
    await present(api);
    expect(effects.map((e) => e[1])).toEqual([true]);
    expect(api.getSnapshot().shareSilent).toBe(false);
    api.executeCommand("toggleAudio");
    await flush();
    expect(me().audioMuted).toBe(true);
    expect(effects).toHaveLength(1); // muting keeps the video's sound going
    await present(api);
    expect(effects.map((e) => e[1])).toEqual([true, false]);
    expect(shared[0].stopped).toBe(true);
  });

  it("moves to the new microphone when the teacher switches mic mid-share", async () => {
    const { fake, effects } = setup();
    const { api } = await start(fake);
    await present(api);
    api.executeCommand("setMicrophoneDevice", "mic-2");
    await flush();
    expect(effects.map((e) => e[1])).toEqual([true, false, true]);
    expect(effects[2][0]).not.toBe(effects[0][0]);
  });

  it("is sent on its own without a mic, and makes way for one that appears", async () => {
    const { fake, effects, shared } = setup({ mic: false });
    const { api, conf, me } = await start(fake);
    await present(api);
    expect(conf.localTracks).toContain(shared[0]);
    expect(me().audioTrack).toBe(shared[0]);
    fake.deny = [];
    api.executeCommand("toggleAudio");
    await flush();
    expect(conf.localTracks).not.toContain(shared[0]);
    expect(conf.localTracks.filter((t) => t.getType() === "audio")).toHaveLength(1);
    expect(effects.map((e) => e[1])).toEqual([true]);
  });

  it("says so when the share came without sound", async () => {
    const { fake } = setup({ sound: false });
    const { api } = await start(fake);
    await present(api);
    expect(api.getSnapshot().shareSilent).toBe(true);
    await present(api);
    expect(api.getSnapshot().shareSilent).toBe(false);
  });
});
