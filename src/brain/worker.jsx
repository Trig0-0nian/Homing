// The worker's front door. Also usable in the page itself, for browsers that refuse workers.
import weights from "../listener/weights.json";
import { Brain } from "./brain.jsx";
import { METHODS } from "./protocol.jsx";

const brain = new Brain(weights);
const handle = (method, args) => { if (!METHODS.includes(method)) throw new Error("Unknown request: " + method); return brain[method](args); };

const inWorker = typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope;
if (inWorker) {
  let warming = false;
  const warm = () => { if (brain.warm()) setTimeout(warm, 0); else warming = false; };
  self.onmessage = ({ data: { id, method, args } }) => {
    try {
      const out = handle(method, args), hand = [];
      if (out?.p) hand.push(out.p.buffer, out.inside.buffer, ...(out.rim ? [out.rim.buffer] : []));
      if (out?.ground) hand.push(...Object.values(out.ground).map((a) => a.buffer), ...(out.meshes ? [out.meshes.flat.buffer, out.meshes.solid.buffer] : []));
      self.postMessage({ id, out }, hand);
    } catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
    if (method === "load" && !warming) { warming = true; setTimeout(warm, 60); }
  };
  self.postMessage({ hello: true });
} else {
  self.HomingBrain = { handle, warm: () => brain.warm() };
}
