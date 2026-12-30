/**
 * The sound of a shared tab or screen (a YouTube video, say), mixed into the microphone.
 *
 * A call carries one audio track per person, so the share's sound can't be sent beside the mic.
 * This is a lib-jitsi-meet "stream effect" on the mic track: the library sends whatever
 * `startEffect` returns, and asks the effect to do the muting. Muting silences the microphone
 * only, so a teacher can stop talking and the video is still heard.
 */
export class ShareAudioEffect {
  private context: AudioContext | null = null;
  private mic: MediaStreamTrack | null = null;

  constructor(private shared: MediaStreamTrack) {}

  isEnabled(track: { getType(): string }) {
    return track.getType() === "audio";
  }

  startEffect(micStream: MediaStream): MediaStream {
    this.mic = micStream.getAudioTracks()[0] ?? null;
    const context = new AudioContext();
    this.context = context;
    const out = context.createMediaStreamDestination();
    context.createMediaStreamSource(micStream).connect(out);
    context.createMediaStreamSource(new MediaStream([this.shared])).connect(out);
    void context.resume?.();
    return out.stream;
  }

  stopEffect() {
    void this.context?.close().catch(() => undefined);
    this.context = null;
  }

  /** A disabled mic track feeds silence into the mix; the shared sound is untouched. */
  setMuted(muted: boolean) {
    if (this.mic) this.mic.enabled = !muted;
  }

  isMuted() {
    return !this.mic?.enabled;
  }
}
