// npm run build: bundles everything into one index.html that opens from a double-click.
import { build } from "esbuild";
import temml from "temml";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

async function main() {
// Formulas are set once, here, as native MathML. The page carries no maths library.
const tex = JSON.parse(readFileSync("src/ui/formulas.json", "utf8")), MATH = {};
for (const [k, t] of Object.entries(tex)) MATH[k] = { block: temml.renderToString(t, { displayMode: true }), inline: temml.renderToString(t) };
const out = await build({ define: { __MATH__: JSON.stringify(MATH) },  entryPoints: ["src/main.jsx"], bundle: true, minify: !process.argv.includes("--plain"), format: "iife", target: ["chrome111", "firefox113", "safari16.4"], write: false, legalComments: "none", loader: { ".json": "json" }, jsxFactory: "h", charset: "utf8" });
// The engine is bundled apart from the page and carried inside it as text, to be started as a worker.
const brain = await build({ entryPoints: ["src/brain/worker.jsx"], bundle: true, minify: !process.argv.includes("--plain"), format: "iife", target: ["chrome111", "firefox113", "safari16.4"], write: false, legalComments: "none", charset: "utf8" });
const safe = (t) => t.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
const css = await build({ entryPoints: ["src/styles.css"], bundle: true, minify: true, write: false, loader: { ".css": "css" } });
const font = (f) => readFileSync("src/fonts/" + f).toString("base64");
const face = (family, file, extra) => `@font-face{font-family:${family};src:url(data:font/woff2;base64,${font(file)}) format("woff2");font-display:block;${extra}}`;
const faces = [face("Anek", "anek-latin.woff2", "font-weight:100 800;font-stretch:75% 125%"), face('"Anek Bengali"', "anek-bangla.woff2", "font-weight:400 800;unicode-range:U+0964-0965,U+0980-09FF,U+200C-200D,U+25CC")];
if (existsSync("src/fonts/math.woff2")) faces.push(face('"Homing Math"', "math.woff2", ""));
const site = JSON.parse(readFileSync("package.json", "utf8")).homepage || "";
const html = readFileSync("src/app.html", "utf8").replaceAll("%SITE%", site && site.replace(/\/*$/, "/")).replace("/*STYLE*/", () => faces.join("") + css.outputFiles[0].text).replace("/*BRAIN*/", () => safe(brain.outputFiles[0].text)).replace("/*SCRIPT*/", () => safe(out.outputFiles[0].text));
writeFileSync("index.html", html);
console.log(`index.html  ${(html.length / 1024).toFixed(0)} KB`);
}
main();
