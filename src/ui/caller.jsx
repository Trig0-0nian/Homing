// The other end of an open line. No map, no birds: a big box and big buttons, light enough
// for an old phone on a bad connection.
import { Line } from "../online/line.jsx";
import { hush, onVoices, readAloud, voiceFor } from "../online/aloud.jsx";
import { canListen, listenIn } from "../online/voice.jsx";
import { h, swap } from "./h.jsx";
import { icon } from "./icons.jsx";

const digits = { bn: "bn-BD", es: "es", en: "en" };
const WORDS = {
  en: { ask: "Where are you?", hint: "Say what is around you. They can read it as you type.", yes: "Yes", no: "No", speak: "Speak", wait: "Connecting…", on: "They can see this.", off: "No signal. Keep typing, it will go when it can.", code: "en-US", name: "English",
    share: "Share my location", looking: "Asking the phone…", sent: (m) => `Location sent. The phone may be up to ${m} m off, so your words still help.`, later: "Your location will go as soon as they pick up.", lost: "The phone couldn’t say. Your words are enough.", hear: "Read it out" },
  bn: { ask: "আপনি কোথায়?", hint: "আশেপাশে কী আছে বলুন। আপনি লিখলেই তারা দেখতে পাবে।", yes: "হ্যাঁ", no: "না", speak: "বলুন", wait: "সংযোগ হচ্ছে…", on: "তারা দেখতে পাচ্ছে।", off: "সিগন্যাল নেই। লিখতে থাকুন।", code: "bn-BD", name: "বাংলা",
    share: "আমার লোকেশন পাঠান", looking: "ফোন খুঁজছে…", sent: (m) => `লোকেশন পাঠানো হয়েছে। ফোনের ${m} মিটার পর্যন্ত ভুল হতে পারে, তাই আপনার কথাও দরকার।`, later: "তারা যুক্ত হলেই আপনার লোকেশন চলে যাবে।", lost: "ফোন বলতে পারল না। আপনার কথাই যথেষ্ট।", hear: "পড়ে শোনান" },
  es: { ask: "¿Dónde está?", hint: "Diga qué hay a su alrededor. Lo leen mientras escribe.", yes: "Sí", no: "No", speak: "Hablar", wait: "Conectando…", on: "Ya lo están viendo.", off: "Sin señal. Siga escribiendo.", code: "es-US", name: "Español",
    share: "Enviar mi ubicación", looking: "Preguntando al teléfono…", sent: (m) => `Ubicación enviada. El teléfono puede fallar por ${m} m, así que sus palabras ayudan.`, later: "Su ubicación se enviará en cuanto contesten.", lost: "El teléfono no pudo saberlo. Con sus palabras basta.", hear: "Leer en voz alta" },
};

export function callerPage(root, key) {
  let lang = /^bn/.test(navigator.language) ? "bn" : /^es/.test(navigator.language) ? "es" : "en", state = "opening", stop = null, timer = 0;
  let spot = null, place = "", listens = false; // listens: once they ask to hear one, the rest are read out too
  const box = h("textarea", { rows: "4", oninput: () => { clearTimeout(timer); timer = setTimeout(push, 120); } });
  const title = h("h1"), hint = h("p"), status = h("p", { class: "state", role: "status" }), where = h("p", { class: "state", role: "status" }), asks = h("div", { class: "asks", "aria-live": "assertive" }), langs = h("div", { class: "tabs" });
  const speak = h("button", { class: "btn quiet", onclick: () => talk() }), share = h("button", { class: "btn quiet", onclick: () => locate() }), hearTitle = h("button", { class: "ico hear", onclick: () => { listens = true; readAloud(`${WORDS[lang].ask} ${WORDS[lang].hint}`, lang); } }, icon("sound", 24));
  const push = () => line.send({ type: "text", text: box.value, lang });
  const line = new Line(key, "caller", {
    relays: window.HOMING_RELAYS,
    onState: (s) => { state = s; draw(); if (s === "talking") { push(); if (spot) line.send(spot); } },
    onMessage: (m) => {
      if (m.type !== "ask") return;
      navigator.vibrate?.([60, 60, 60]);
      const tongue = m.lang || lang, w = WORDS[tongue] || WORDS.en, say = () => readAloud(m.text, tongue);
      const card = h("div", { class: "ask-card on-rail" }, h("p", { lang: tongue }, h("span", null, m.text), voiceFor(tongue) && h("button", { class: "ico hear", "aria-label": w.hear, title: w.hear, onclick: () => { listens = true; say(); } }, icon("sound", 26))),
        h("div", null, [true, false].map((y) => h("button", { onclick: () => { hush(); line.send({ type: "reply", id: m.id, yes: y, lang }); card.remove(); } }, icon(y ? "check" : "close", 22), h("span", null, y ? w.yes : w.no)))));
      asks.prepend(card);
      if (listens) say();
    },
  });
  const talk = () => { if (stop) { stop(); return; } const was = box.value ? box.value + " " : ""; stop = listenIn(WORDS[lang].code, { onText: (t) => { box.value = was + t; push(); }, onEnd: () => { stop = null; draw(); } }); draw(); };
  // Only ever sent when they press the button, and only down this line.
  const locate = () => {
    place = "looking"; draw();
    navigator.geolocation.getCurrentPosition(({ coords: c }) => { spot = { type: "spot", lat: c.latitude, lon: c.longitude, miss: Math.min(100000, Math.max(3, c.accuracy || 50)) }; place = "sent"; line.send(spot); draw(); }, () => { place = "lost"; draw(); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  };
  const draw = () => {
    const w = WORDS[lang];
    document.documentElement.lang = lang;
    title.textContent = w.ask; hint.textContent = w.hint; box.setAttribute("aria-label", w.ask);
    status.textContent = { opening: w.wait, waiting: w.wait, talking: w.on, offline: w.off }[state];
    where.hidden = !place; where.textContent = place === "sent" && state !== "talking" ? w.later : place === "sent" ? w.sent(Math.round(spot.miss).toLocaleString(digits[lang])) : w[place] || "";
    speak.hidden = !canListen(); swap(speak, icon(stop ? "close" : "mic", 20), h("span", null, w.speak)); speak.setAttribute("aria-pressed", String(!!stop));
    share.hidden = !navigator.geolocation; share.disabled = place === "looking"; swap(share, icon("lost", 20), h("span", null, w.share));
    hearTitle.hidden = !voiceFor(lang); hearTitle.setAttribute("aria-label", w.hear); hearTitle.title = w.hear;
    swap(langs, Object.entries(WORDS).map(([k, v]) => h("button", { "aria-pressed": String(k === lang), lang: k, onclick: () => { lang = k; hush(); draw(); push(); } }, v.name)));
  };
  root.className = "caller-page";
  root.append(h("main", null, langs, h("div", { class: "head" }, title, hearTitle), hint, asks, box, h("div", { class: "act" }, speak, share), status, where));
  onVoices(draw);
  draw(); line.open(); box.focus();
  return line;
}
