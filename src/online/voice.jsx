// Speech to text, where the browser has it. Chrome and Edge send the audio to their own
// service for this, which is why the button only exists with a signal.
export const canListen = () => typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
export const VOICES = [["en-US", "English"], ["bn-BD", "বাংলা"], ["es-US", "Español"]];

export function listenIn(lang, { onText, onEnd }) {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition, r = new R();
  r.lang = lang; r.interimResults = true; r.continuous = true;
  let said = "", why = "";
  r.onresult = (e) => {
    let live = "";
    for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript.trim(); if (e.results[i].isFinal) said += (said ? ". " : "") + t; else live += " " + t; }
    onText((said + (live.trim() ? (said ? ". " : "") + live.trim() : "")).trim());
  };
  r.onerror = (e) => { why = e.error; };
  r.onend = () => onEnd(why);
  r.start();
  return () => r.stop();
}
