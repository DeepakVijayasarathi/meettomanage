import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeJitsiApi } from "./NativeJitsiApi";
import { createFakeLib, EVENTS, FakeTrack, type FakeLib } from "./fakeLibJitsi";

const flush = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};

async function start(fake: FakeLib) {
  window.JitsiMeetJS = fake;
  window.config = { hosts: { domain: "meet.test", muc: "conference.meet.test" } };
  const api = await NativeJitsiApi.create("meet.test", { roomName: "room", userInfo: { displayName: "Priya" } });
  api.join();
  await flush();
  return { api, conf: fake.lastConference! };
}

const person = (api: NativeJitsiApi, id: string) => api.getSnapshot().participants.find((p) => p.id === id);

describe("staying in the class on a bad network", () => {
  let fake: FakeLib;
  beforeEach(() => {
    fake = createFakeLib();
  });
  afterEach(() => {
    vi.useRealTimers();
    delete window.JitsiMeetJS;
    delete window.config;
  });

  it("rejoins with the same camera, mic, screen share and mute choices", async () => {
    const { api, conf } = await start(fake);
    api.executeCommand("toggleShareScreen");
    await flush();
    api.executeCommand("toggleAudio");
    await flush();
    const sent = [...conf.localTracks];

    fake.lastConference = null;
    await api.reconnect();
    await flush();
    const next = fake.lastConference as unknown as typeof conf;
    expect(next).not.toBe(conf);
    expect(next.localTracks.map((t) => t.getType() + ":" + t.getVideoType())).toEqual(sent.map((t) => t.getType() + ":" + t.getVideoType()));
    expect(api.getSnapshot()).toMatchObject({ phase: "joined", reconnecting: false });
    expect(api.getSnapshot().participants.filter((p) => p.isLocal)).toHaveLength(1);
    expect(api.getSnapshot().participants[0]).toMatchObject({ audioMuted: true });
    expect(api.getSnapshot().participants[0].desktopTrack).toBeDefined();
    // Late events from the dead room change nothing.
    conf.emit(EVENTS.conference.CONFERENCE_LEFT);
    conf.remoteJoin("old", "Ghost");
    expect(person(api, "old")).toBeUndefined();
  });

  it("removes a share the presenter says has ended, even if the server never says so", async () => {
    const { api, conf } = await start(fake);
    const teacher = conf.remoteJoin("t1", "Teacher");
    conf.remoteShare("t1");
    expect(person(api, "t1")?.desktopTrack).toBeDefined();
    conf.emit(EVENTS.conference.PARTICIPANT_PROPERTY_CHANGED, teacher, "m2mShare", "1", "0");
    expect(person(api, "t1")?.desktopTrack).toBeUndefined();
  });

  it("drops the leftover session when the same tab rejoins", async () => {
    const { api, conf } = await start(fake);
    const before = conf.remoteJoin("s1", "Avyaan");
    conf.emit(EVENTS.conference.PARTICIPANT_PROPERTY_CHANGED, before, "m2mClient", undefined, "tabA.100");
    const after = conf.remoteJoin("s2", "Avyaan");
    conf.emit(EVENTS.conference.PARTICIPANT_PROPERTY_CHANGED, after, "m2mClient", undefined, "tabA.200");
    expect(person(api, "s1")).toBeUndefined();
    expect(person(api, "s2")).toBeDefined();
    // The old session's late tracks don't bring it back.
    conf.emit(EVENTS.conference.TRACK_ADDED, new FakeTrack("video", "s1", false));
    expect(person(api, "s1")).toBeUndefined();
  });

  it("sends small video after 8 poor seconds and restores it after 20 good ones", async () => {
    const { conf } = await start(fake);
    const sizes: number[] = [];
    (conf as unknown as { setSenderVideoConstraint: (h: number) => Promise<void> }).setSenderVideoConstraint = async (h) => void sizes.push(h);
    vi.useFakeTimers();
    const report = (q: number) => conf.emit(EVENTS.connectionQuality.LOCAL_STATS_UPDATED, { connectionQuality: q });
    report(10);
    vi.advanceTimersByTime(5000);
    report(90); // a short dip changes nothing
    vi.advanceTimersByTime(10_000);
    expect(sizes).toEqual([]);
    report(10);
    vi.advanceTimersByTime(8000);
    expect(sizes).toEqual([180]);
    report(90);
    vi.advanceTimersByTime(20_000);
    expect(sizes).toEqual([180, 2160]);
  });
});
