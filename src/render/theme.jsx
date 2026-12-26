// Two printings of the same map. Day is turmeric ground, lime walls and ink birds. Night is
// the same town after the shops shut: slate ground, lamplit windows, pale birds.
export const C = { land: 0, plot: 1, furrow: 2, grass: 3, lane: 4, main: 5, water: 6, ripple: 7, rail: 8, roofA: 9, roofB: 10, roofC: 11, mark: 12, trim: 13, leaf: 14, leafLow: 15, ghost: 16, ink: 17, sand: 18, metal: 19 };

export const THEMES = {
  day: {
    land: "#f0b434", plot: "#eaa91f", furrow: "#dc9812", grass: "#d9b23a", lane: "#f9d98a", main: "#fff0c4", water: "#1f5b55", ripple: "#2f746b", rail: "#8a5a17",
    roofA: "#fbe7b8", roofB: "#f5d48c", roofC: "#efc061", mark: "#fffaf0", trim: "#b5321c", leaf: "#7f9433", leafLow: "#5f7a2c", ghost: "#c07a10", ink: "#1d1a16", sand: "#f3c65c", metal: "#6d5a3a",
    shade: [0.8, 0.61, 0.42], cast: [0.36, 0.2, 0.05, 0.34], wash: [0.71, 0.2, 0.11], lamps: 0, lamp: [0.95, 0.72, 0.3], coats: ["ink", "mark", "trim"],
  },
  night: {
    land: "#1f2c31", plot: "#1c282c", furrow: "#26353a", grass: "#263a36", lane: "#34464a", main: "#475b5c", water: "#0f1b22", ripple: "#1d3038", rail: "#6b6a58",
    roofA: "#4b5b5c", roofB: "#415052", roofC: "#384749", mark: "#a9a894", trim: "#b8452c", leaf: "#35513f", leafLow: "#294235", ghost: "#8a6a2c", ink: "#f3e6c4", sand: "#2a3739", metal: "#7d8480",
    shade: [0.5, 0.56, 0.62], cast: [0.02, 0.05, 0.07, 0.42], wash: [0.96, 0.66, 0.24], lamps: 1, lamp: [0.97, 0.74, 0.33], coats: ["ink", "mark", "trim"],
  },
};

export const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
export function paletteArray(theme) {
  const out = new Float32Array(20 * 3);
  for (const [name, i] of Object.entries(C)) out.set(hex(theme[name]), i * 3);
  return out;
}
