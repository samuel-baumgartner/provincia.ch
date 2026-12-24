// Puts the browser version of the game into public/play/ before `next build`.
//
// The build is several hundred MB, too large for git, so it is a release file of this repository.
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

// The page itself puts the parts together; it finds their names in page.json.
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(outDir, name), "utf8"));
const writeJson = (name, value) => fs.writeFileSync(path.join(outDir, name), JSON.stringify(value));
const pageData = readJson("page.json");
const partsOf = {};
for (const name of fs.readdirSync(outDir).filter((file) => file.endsWith(".pck"))) {
  const pack = fs.readFileSync(path.join(outDir, name));
  partsOf[name] = [];
  for (let at = 0; at < pack.length; at += PART_BYTES) {
    const part = `${name}.${String(partsOf[name].length).padStart(2, "0")}`;
    fs.writeFileSync(path.join(outDir, part), pack.subarray(at, at + PART_BYTES));
    partsOf[name].push(part);
  }
  fs.rmSync(path.join(outDir, name));
}
for (const pack of Object.values(pageData.packs)) pack.parts = pack.parts.flatMap((name) => partsOf[name]);
writeJson("page.json", pageData);
// Added to a phone's home screen, the game opens /play and not the folder of one version.
writeJson("manifest.json", { ...readJson("manifest.json"), start_url: "/play", scope: "/play" });

const counter = fs.readFileSync(path.join(root, "scripts/play-counter.js"), "utf8");

// The page is served at /play, its files at /play/<version>/.
const head = `
		<base href="/play/${game.version}/">
		<meta name="description" content="Play Provincia, a Roman colony builder, in your browser, on a computer or a phone.">
		<link rel="canonical" href="https://provincia.ch/play">
		<script>
${counter}		</script>`;
const pagePath = path.join(outDir, "index.html");
const page = fs.readFileSync(pagePath, "utf8");
const marker = '<meta charset="utf-8">';
if (!page.includes(marker)) throw new Error("web game: index.html has no charset line to insert after");
fs.writeFileSync(path.join(playDir, "index.html"), page.replace(marker, () => marker + head));
fs.rmSync(pagePath);
console.log(`web game ${game.version}: ${Object.values(partsOf).flat().length} parts in public/play/${game.version}`);
