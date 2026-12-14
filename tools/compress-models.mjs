/* Compress the game's glTF models with meshopt (EXT_meshopt_compression):
   geometry and animation tracks, about 2.5x smaller to download. three.js
   decodes them through vendor/three/addons/libs/meshopt_decoder.module.js
   (game/rig.js, game/world.js set it on their GLTFLoader).

   Run after tools/blender/build_all.py rebuilds the rig:
     node tools/compress-models.mjs            every model below
     node tools/compress-models.mjs <file...>  just these

   The character is quantized over one volume for the whole scene: rig.js
   merges a player's pieces into one mesh on one skeleton, which only works
   when every piece shares the same vertex format and dequantization.
   A file that is already compressed is skipped. */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const dirs = ["assets/players/rig", "assets/props"];
const files = process.argv.slice(2).length ? process.argv.slice(2)
  : dirs.flatMap((d) => readdirSync(join(root, d)).filter((f) => f.endsWith(".glb")).map((f) => join(root, d, f)));
const cli = join(root, "node_modules/@gltf-transform/cli/bin/cli.js");

function gltfJson(file) {
  const b = readFileSync(file);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
}

for (const file of files) {
  const json = gltfJson(file);
  if ((json.extensionsUsed || []).includes("EXT_meshopt_compression")) { console.log("already compressed", file); continue; }
  const before = statSync(file).size, tmp = file + ".tmp.glb";
  /* (clip files have no meshes, so no volume to measure) */
  const args = [cli, "meshopt", file, tmp, ...(json.meshes ? ["--quantization-volume", "scene"] : [])];
  if (/character\.glb$/.test(file)) args.push("--quantize-position", "16", "--quantize-texcoord", "14");
  execFileSync(process.execPath, args, { stdio: "inherit" });
  renameSync(tmp, file);
  console.log(`${file}: ${(before / 1024).toFixed(0)} KB -> ${(statSync(file).size / 1024).toFixed(0)} KB`);
}
