// Puts the browser version of the game into public/play/ before `next build`.
//
// The build is 280 MB, too large for git, so it is a release file of this repository.
// `web-game.json` names it; `scripts/publish-web-game.sh` uploads a new one and updates that file.
// `WEB_GAME_ARCHIVE=<file.tar.gz>` uses a local archive instead of the download.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const game = JSON.parse(fs.readFileSync(path.join(root, "web-game.json"), "utf8"));
const playDir = path.join(root, "public/play");
const outDir = path.join(playDir, game.version);
const PART_BYTES = 24 * 1024 * 1024; // browsers do not keep very large single files in their cache

async function readArchive() {
  if (process.env.WEB_GAME_ARCHIVE) return fs.readFileSync(process.env.WEB_GAME_ARCHIVE);
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(game.url);
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${game.url}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === 3) throw error;
      console.warn(`web game: ${error.message}, trying again`);
    }
  }
}

if (fs.existsSync(path.join(playDir, "index.html")) && fs.existsSync(outDir)) {
  console.log(`web game ${game.version} is already in public/play`);
  process.exit(0);
}

const archive = await readArchive();
const sha256 = createHash("sha256").update(archive).digest("hex");
if (sha256 !== game.sha256) throw new Error(`web game: checksum is ${sha256}, expected ${game.sha256}`);

fs.rmSync(playDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
execFileSync("tar", ["-xzf", "-", "-C", outDir], { input: archive });

const packPath = path.join(outDir, "index.pck");
const pack = fs.readFileSync(packPath);
const parts = [];
for (let at = 0; at < pack.length; at += PART_BYTES) {
  const name = `index.pck.${String(parts.length).padStart(2, "0")}`;
  fs.writeFileSync(path.join(outDir, name), pack.subarray(at, at + PART_BYTES));
  parts.push(name);
}
fs.rmSync(packPath);

// The page is served at /play, its files at /play/<version>/. Godot asks for index.pck as one
// file; this hands it the parts one after another.
const head = `
		<base href="/play/${game.version}/">
		<meta name="description" content="Play Provincia, a Roman colony builder, in your browser.">
		<link rel="canonical" href="https://provincia.ch/play">
		<script>
(() => {
	const parts = ${JSON.stringify(parts)};
	const realFetch = globalThis.fetch;
	const load = async (name) => {
		for (let attempt = 1; ; attempt++) {
			try {
				const response = await realFetch(name);
				if (!response.ok) throw new Error("Failed loading file '" + name + "'");
				return new Uint8Array(await response.arrayBuffer());
			} catch (error) {
				if (attempt === 4) throw error;
				await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
			}
		}
	};
	globalThis.fetch = (file, ...rest) => {
		if (file !== "index.pck") return realFetch(file, ...rest);
		let next = 0;
		return Promise.resolve(new Response(new ReadableStream({
			async pull(controller) {
				if (next === parts.length) controller.close();
				else controller.enqueue(await load(parts[next++]));
			},
		}), { headers: { "Content-Type": "application/octet-stream" } }));
	};
})();
		</script>`;
const pagePath = path.join(outDir, "index.html");
const page = fs.readFileSync(pagePath, "utf8");
const marker = '<meta charset="utf-8">';
if (!page.includes(marker)) throw new Error("web game: index.html has no charset line to insert after");
fs.writeFileSync(path.join(playDir, "index.html"), page.replace(marker, () => marker + head));
fs.rmSync(pagePath);
console.log(`web game ${game.version}: ${parts.length} parts in public/play/${game.version}`);
