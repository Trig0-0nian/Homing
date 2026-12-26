// Twenty lines instead of a framework: JSX that makes real DOM nodes.
export function h(tag, props, ...kids) {
  if (typeof tag === "function") return tag({ ...props, children: kids });
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "ref") v(el);
    else if (k === "style") el.style.cssText = v;
    else if (k in el && k !== "list" && typeof v !== "string") el[k] = v;
    else el.setAttribute(k === "className" ? "class" : k, v === true ? "" : v);
  }
  add(el, kids);
  return el;
}
export function add(el, kids) {
  for (const k of [kids].flat(9)) if (k != null && k !== false && k !== true) el.append(k instanceof Node ? k : String(k));
  return el;
}
export const swap = (el, ...kids) => { el.replaceChildren(); return add(el, kids); };
export const store = {
  get(k, fallback) { try { const v = localStorage.getItem("homing." + k); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem("homing." + k, JSON.stringify(v)); } catch { /* private window: carry on without it */ } },
};
