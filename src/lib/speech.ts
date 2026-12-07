export const VOICE_LANGUAGES = [
  ["en-IN", "English (India)"], ["hi-IN", "हिन्दी"], ["ta-IN", "தமிழ்"], ["te-IN", "తెలుగు"],
  ["kn-IN", "ಕನ್ನಡ"], ["ml-IN", "മലയാളം"], ["mr-IN", "मराठी"], ["gu-IN", "ગુજરાતી"],
  ["bn-IN", "বাংলা"], ["pa-IN", "ਪੰਜਾਬੀ"], ["ur-IN", "اردو"], ["ar-AE", "العربية"],
  ["en-US", "English (US)"], ["en-GB", "English (UK)"], ["es-ES", "Español"], ["fr-FR", "Français"],
] as const;

const PREMIUM_HINTS = /natural|neural|online|enhanced|premium|google|microsoft|siri/i;

export function voicesForLanguage(voices: SpeechSynthesisVoice[], language: string) {
  const base = language.toLowerCase().split("-")[0];
  return voices
    .filter((voice) => voice.lang.toLowerCase().replace("_", "-").split("-")[0] === base)
    .sort((left, right) => voiceScore(right, language) - voiceScore(left, language));
}

function voiceScore(voice: SpeechSynthesisVoice, language: string) {
  const normalized = voice.lang.toLowerCase().replace("_", "-");
  let score = normalized === language.toLowerCase() ? 10 : 1;
  if (PREMIUM_HINTS.test(voice.name)) score += 8;
  if (voice.default) score += 2;
  if (!voice.localService) score += 1;
  return score;
}

export function bestVoice(voices: SpeechSynthesisVoice[], language: string, preferredUri = "") {
  return voices.find((voice) => voice.voiceURI === preferredUri) ?? voicesForLanguage(voices, language)[0] ?? null;
}

export function speechText(text: string) {
  return text.replace(/https?:\/\/[^\s)]+/g, "").replace(/[*•_#`]/g, "").replace(/\s+/g, " ").trim().slice(0, 4000);
}
