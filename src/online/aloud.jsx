// The phone's own voice, for people who would sooner listen than read. Works with no signal on
// most phones. If the phone has no voice for a language, the button isn't shown.
const S = typeof window === "undefined" ? null : window.speechSynthesis;
export const voiceFor = (lang) => S?.getVoices().find((v) => v.lang.toLowerCase().replace("_", "-").split("-")[0] === lang) || null;
export const onVoices = (fn) => S?.addEventListener?.("voiceschanged", fn);
export const hush = () => S?.cancel();
export function readAloud(text, lang) {
  const voice = voiceFor(lang);
  if (!voice) return false;
  S.cancel();
  S.speak(Object.assign(new SpeechSynthesisUtterance(text), { voice, lang: voice.lang, rate: 0.92 }));
  return true;
}
