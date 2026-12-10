/* The web and Android build: node tools/build.mjs  ->  dist/

   The source has no version numbers on its files. This build:
   1. copies what the game ships into dist/ (not the source recordings, the
      tools, the tests or the old character models: tools/precache.json);
   2. minifies the code and the styles;
   3. gives every code file the same build id (?v=<id>), so a browser never
      mixes old and new code, and each module loads once;
   4. writes the service worker's cache name and file list.
   Capacitor packs dist/ into the Android app (capacitor.config.json). */
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { extname, join, sep } from "node:path";
import { execFileSync } from "node:child_process";
import { transform } from "esbuild";

const ROOT = process.cwd();
const OUT = join(ROOT, "dist");
const config = JSON.parse(await readFile(join(ROOT, "tools/precache.json"), "utf8"));

/* what ships: the page, its scripts and styles, and these folders */
const SHIP_DIRS = ["game", "assets", "vendor", "music", "gallary"];
const SHIP_FILES = (await readdir(ROOT)).filter((f) => /\.(html|css|js|webmanifest)$/.test(f));
const excluded = (rel) => config.exclude.some((x) => (x.endsWith("/") ? rel.startsWith(x) : rel === x))
  || /(^|\/)(README|CREDITS)[^/]*$|\.(md|py|blend|blend1|psd|wav)$/i.test(rel);

const posix = (p) => p.split(sep).join("/");
async function walk(dir) {
  const out = [];
  for (const entry of await readdir(join(ROOT, dir), { withFileTypes: true })) {
    const rel = posix(join(dir, entry.name));
    if (entry.isDirectory()) out.push(...(await walk(rel)));
    else out.push(rel);
  }
  return out;
}

await rm(OUT, { recursive: true, force: true });
const files = [...SHIP_FILES];
for (const dir of SHIP_DIRS) files.push(...(await walk(dir)));
const shipped = files.filter((f) => !excluded(f));

/* the build id: a hash of every code file, so it changes only when code does */
const CODE = /\.(m?js|css|html|json|webmanifest)$/;
const hash = createHash("sha256");
for (const f of shipped.filter((f) => CODE.test(f)).sort()) hash.update(f).update(await readFile(join(ROOT, f)));
const BUILD = hash.digest("hex").slice(0, 10);

/* local .js and .css references get ?v=<build> */
const versionJs = (code) => code.replace(
  /((?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["'])(\.{1,2}\/[^"'?]+?\.m?js)(["'])/g,
  (_, a, path, b) => `${a}${path}?v=${BUILD}${b}`);
const versionHtml = (html) => html
  .replace(/(<(?:script|link)\b[^>]*?\b(?:src|href)=")(?!https?:|\/\/)([^"?]+?\.(?:js|css))(")/g, (_, a, path, b) => `${a}${path}?v=${BUILD}${b}`)
  .replace(/(import\(\s*["'])(\.\/[^"'?]+?\.js)(["'])/g, (_, a, path, b) => `${a}${path}?v=${BUILD}${b}`)
  .replace(/<head>/, `<head>\n  <meta name="wcc-build" content="${BUILD}">`);

const isModule = (code) => /^\s*(import|export)\s/m.test(code);

/* Music plays under menus and scenes: 96 kbps is plenty. Encoded once and
   kept in .build-cache/ by the source file's hash. Without ffmpeg the
   original is shipped. */
const MUSIC = /^(music|assets\/story-music)\/.+\.mp3$/;
const CACHE_DIR = join(ROOT, ".build-cache");
let ffmpeg = true;
try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { ffmpeg = false; console.warn("ffmpeg not found: music is shipped as it is."); }
async function music(src, dst) {
  const data = await readFile(src);
  const key = createHash("sha256").update(data).digest("hex").slice(0, 16);
  const cached = join(CACHE_DIR, key + ".mp3");
  try { await stat(cached); } catch {
    await mkdir(CACHE_DIR, { recursive: true });
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", src, "-map", "0:a", "-b:a", "96k", "-ar", "44100", cached]);
  }
  const small = await readFile(cached);
  await writeFile(dst, small.length < data.length ? small : data);
}
let bytesIn = 0, bytesOut = 0;
for (const rel of shipped) {
  const src = join(ROOT, rel);
  const dst = join(OUT, rel);
  await mkdir(join(dst, ".."), { recursive: true });
  const ext = extname(rel);
  const vendor = rel.startsWith("vendor/") || rel.startsWith("assets/vendor/");
  if (ext === ".js" && !vendor) {
    const code = await readFile(src, "utf8");
    const module = isModule(code);
    /* a classic script's top-level names are shared with the other scripts:
       esbuild keeps them when no format is given */
    const min = await transform(versionJs(code), { loader: "js", minify: true, ...(module ? { format: "esm" } : {}), legalComments: "none", target: "es2020" });
    bytesIn += code.length; bytesOut += min.code.length;
    await writeFile(dst, min.code);
  } else if (ext === ".css" && !vendor) {
    const code = await readFile(src, "utf8");
    const min = await transform(code, { loader: "css", minify: true });
    bytesIn += code.length; bytesOut += min.code.length;
    await writeFile(dst, min.code);
  } else if (ffmpeg && MUSIC.test(rel)) {
    await music(src, dst);
  } else if (ext === ".html") {
    await writeFile(dst, versionHtml(await readFile(src, "utf8")));
  } else {
    await cp(src, dst);
  }
}

/* the service worker: a cache per build, the code plus the listed assets */
const precache = ["./", ...shipped.filter((f) => /\.(m?js|css|html|webmanifest)$/.test(f) && f !== "sw.js" && !f.startsWith("assets/vendor/")), ...config.assets];
for (const f of config.assets) if (!shipped.includes(f)) throw new Error(`precache.json lists ${f}, which is not in the build`);
const versioned = (f) => (/\.(m?js|css)$/.test(f) && !f.startsWith("vendor/") ? `${f}?v=${BUILD}` : f);
let sw = await readFile(join(ROOT, "sw.js"), "utf8");
sw = sw.replace(/const CACHE = "[^"]*";/, `const CACHE = "wcc-${BUILD}";`)
  .replace(/const CORE = \[[\s\S]*?\];/, `const CORE = ${JSON.stringify(precache.map(versioned), null, 2)};`);
await writeFile(join(OUT, "sw.js"), (await transform(sw, { loader: "js", minify: true })).code);

let total = 0;
for (const f of shipped) total += (await stat(join(OUT, f))).size;
let cached = 0;
for (const f of precache.slice(1)) cached += (await stat(join(OUT, f))).size;
await writeFile(join(OUT, "build.json"), JSON.stringify({ build: BUILD, files: shipped.length, builtAt: new Date().toISOString() }, null, 2));
const mb = (n) => (n / 1048576).toFixed(1) + " MB";
console.log(`Build ${BUILD}: ${shipped.length} files, ${mb(total)} in dist/`);
console.log(`Code ${mb(bytesIn)} -> ${mb(bytesOut)} minified; offline install ${precache.length} files, ${mb(cached)}`);
