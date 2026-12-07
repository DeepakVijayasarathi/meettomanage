import { describe, expect, it } from "vitest";
import { bestVoice, speechText, voicesForLanguage } from "./speech";

function voice(name: string, lang: string, voiceURI = name, defaultVoice = false) {
  return { name, lang, voiceURI, default: defaultVoice, localService: true } as SpeechSynthesisVoice;
}

describe("speech voice selection", () => {
  it("prefers a natural regional voice", () => {
    const voices = [voice("System English", "en-US"), voice("Microsoft Neerja Online Natural", "en-IN")];
    expect(voicesForLanguage(voices, "en-IN")[0].name).toContain("Natural");
    expect(bestVoice(voices, "en-IN")?.lang).toBe("en-IN");
  });

  it("honors a manually selected voice and cleans spoken text", () => {
    const voices = [voice("First", "hi-IN", "first"), voice("Second", "hi-IN", "second")];
    expect(bestVoice(voices, "hi-IN", "second")?.name).toBe("Second");
    expect(speechText("**Open** https://example.com now")).toBe("Open now");
  });

  it("selects female and male voice preferences when names are recognised", () => {
    const voices = [voice("Microsoft Ravi Natural", "en-IN", "ravi"), voice("Microsoft Neerja Natural", "en-IN", "neerja")];
    expect(bestVoice(voices, "en-IN", "", "female")?.voiceURI).toBe("neerja");
    expect(bestVoice(voices, "en-IN", "", "male")?.voiceURI).toBe("ravi");
  });
});
