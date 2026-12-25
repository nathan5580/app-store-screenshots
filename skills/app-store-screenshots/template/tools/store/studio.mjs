// Produce the complete Viaduc release from reviewed simulator recordings.
// This program never installs apps, transmits files or invokes an upload tool.
import { execFileSync } from "node:child_process";
import { readFile, mkdir, writeFile, copyFile, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import sharp from "sharp";
import { inspectCapture, loadFrame, WIDTH, HEIGHT, sha256 } from "./frames.mjs";
import { deckFor } from "./decks.mjs";
import { fileDigest, publishOnce, reviewedCut } from "./inputs.mjs";

const { values: args } = parseArgs({ options: {
  inputs: { type: "string" }, out: { type: "string" }, check: { type: "boolean" },
  film: { type: "boolean" }, prepare: { type: "boolean" },
  park: { type: "string" }, elo: { type: "string" }, link: { type: "string" }
} });
if (!args.inputs || [args.check, args.out, args.prepare].filter(Boolean).length !== 1 ||
    (!args.prepare && (args.park || args.elo || args.link)) ||
    (args.prepare && (!args.park || !args.elo || args.film))) {
  throw Error("Use --inputs Captures with --prepare --park CUTS --elo CUTS [--link CUTS], --check [--film] or --out NEW_FOLDER [--film].");
}
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(args.inputs);
const icons = join(root, "Rendus");
const planFile = join(here, "mobility.json");
const readJSON = async path => JSON.parse(await readFile(path, "utf8"));
const config = await readJSON(planFile);
const recipe = join(root, "montage.json");
const writeJSON = (path, value) => writeFile(path, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
const source = name => join(root, name, "source.mov");
const raw = name => join(root, name, "raw");
const icon = (name, variant = "01-Viaduc") => join(icons, variant + "-" + name + "-Light.png");
const selections = args.prepare ? {} : await readJSON(recipe);
const recordings = config.previews.map(({ capture }) => capture);
if (args.link || args.film) recordings.push("linkFR");

for (const name of recordings) {
  const file = source(name);
  if (!args.prepare && !Object.hasOwn(selections, name))
    throw Error("Missing cuts for " + name + " in montage.json.");
  const streams = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v",
    "-show_entries", "stream=width,height,duration", "-of", "json", file], { encoding: "utf8" })).streams;
  const duration = Number(streams[0]?.duration);
  if (streams.length !== 1 || streams[0].width !== WIDTH || streams[0].height !== HEIGHT ||
      !Number.isFinite(duration) || duration < 15 || duration > 900)
    throw Error("Unexpected native recording: " + name);
  selections[name] = await reviewedCut(file, args.prepare ? args[name.slice(0, -2)] : selections[name].cuts,
    duration, args.prepare ? undefined : selections[name]);
}
if (args.prepare) {
  await writeJSON(recipe, selections);
  console.log("Selections saved to", recipe);
  process.exit(0);
}

// Detect captures interchanged across devices or locales before starting a
// long render. A postflight digest pass detects edits made during rendering.
const inputs = new Map();
const seen = new Set();
const frameDigests = new Map();
for (const { folder, app, locale } of config.decks) {
  const frame = await loadFrame(deckFor(app, locale).finish);
  frameDigests.set(frame.name, frame.digest);
  for (const variant of ["01-Viaduc", "02-Signal"]) {
    const file = icon(folder, variant);
    if (inputs.has(file)) continue;
    const bytes = await readFile(file);
    const meta = await sharp(bytes).metadata();
    if (meta.format !== "png" || meta.width !== meta.height || meta.width < 256)
      throw Error("Use a square Icon Composer PNG of at least 256 px: " + file);
    const digest = sha256(bytes);
    if (seen.has(digest)) throw Error("Duplicate icon: " + file);
    inputs.set(file, digest);
    seen.add(digest);
  }
}
const batches = [...config.decks];
if (args.film) batches.push({ app: "letzpark", locale: "fr-FR", capture: "linkFR" });
for (const { app, locale, capture } of batches) {
  const receipt = join(raw(capture), "capture.json");
  const bytes = await readFile(receipt);
  const doc = JSON.parse(bytes.toString("utf8"));
  if (doc.app !== app || doc.locale !== locale || doc.model !== "iPhone 17 Pro Max" ||
      doc.bundleIdentifier !== (app === "elo" ? "lu.n8.elo" : "NathanWilcke.LuxembourgLiveParking"))
    throw Error("Wrong app, model or language: " + capture);
  inputs.set(receipt, sha256(bytes));
  const expected = deckFor(app,locale).screens.map(([key]) => key);
  if (capture === "linkFR") expected.push("departures", "return");
  for (const key of expected) {
    const file = join(raw(capture), key + ".png");
    const { digest } = await inspectCapture(file);
    if (doc.images[key] !== digest || seen.has(digest)) throw Error("Changed or repeated input: " + file);
    inputs.set(file, digest);
    seen.add(digest);
  }
  console.log("Verified", capture, expected.length, "screens");
}
if (args.check) {
  console.log("Preflight passed. No output written.");
  process.exit(0);
}

const run = (tool, args, json = false) => execFileSync(process.execPath, [join(here, tool + ".mjs"), ...args],
  { stdio: ["ignore", json ? "pipe" : "inherit", "inherit"], encoding: "utf8" });
const encode = async (target, name, capture, report) => {
  const cut = selections[capture];
  const out = join(target, "Apercus", name + "-fr-FR.mp4");
  const info = JSON.parse(run("preview", ["--source", source(capture), "--cuts", cut.cuts, "--out", out], true));
  if (Number(info.video[6]) !== cut.frames) throw Error("Unexpected video duration: " + capture);
  await writeJSON(join(target, "Controles", report + ".json"),
    { ...info, capture, sourceDigest: cut.sha256 });
};
await publishOnce(resolve(args.out), async stage => {
  const store = join(stage, "AppStore");
  const controls = join(store, "Controles");
  await mkdir(controls, { recursive: true });
  for (const { app, folder, locale, report, capture } of config.decks) {
    const dir = join(stage, report);
    run("render", ["--app", app, "--locale", locale, "--raw", raw(capture), "--icon", icon(folder), "--out", dir]);
    const manifest = await readJSON(join(dir, "manifest.json"));
    if (manifest.frameDigest !== frameDigests.get(manifest.frame)) throw Error("Device frame changed during export.");
    await mkdir(join(store, folder), { recursive: true });
    await mkdir(join(stage, "Web", folder), { recursive: true });
    await rename(join(dir, "screenshots"), join(store, folder, locale));
    await rename(join(dir, "web"), join(stage, "Web", folder, locale));
    await rename(join(dir, "manifest.json"), join(controls, report + ".json"));
    await rm(dir, { recursive: true });
  }
  for (const item of config.previews) await encode(store, item.folder, item.capture, item.report);
  run("bundle", ["--root", store, "--plan", planFile, "--out", join(stage, "AppStore.zip")]);
  run("gallery", ["--root", store, "--icons", icons, "--out", join(stage, "Studio.html")]);
  if (args.film) {
    // Keep matched clocks on the two phones. The cross-app recording stays
    // outside both native previews and is never placed inside AppStore.zip.
    const film = join(stage, "Montage");
    await mkdir(join(film, "Controles"), { recursive: true });
    await encode(film, "LetzPark", "linkFR", "parkFilm");
    for (const file of ["Apercus/Elo-fr-FR.mp4", "Controles/eloFilm.json"])
      await copyFile(join(store, file), join(film, file));
    const args = ["--root", film, "--icons", icons, "--parking", raw("linkFR"),
      "--elo", raw("eloFR"), "--transfer", raw("linkFR")];
    run("film", [...args, "--proof", "--out", join(stage, "Planche-film.jpg")]);
    run("film", [...args, "--out", join(stage, "Du-parking-au-tram.mp4")]);
    await rm(film, { recursive: true });
  }
  for (const name of recordings) inputs.set(source(name), selections[name].sha256);
  for (const [file, digest] of inputs) {
    if (await fileDigest(file) !== digest) throw Error("Source changed during export: " + file);
  }
  await writeJSON(join(stage, "Montage.json"), Object.fromEntries(recordings.map(id => [id, selections[id]])));
});
console.log("Verified. Open", join(resolve(args.out), "Studio.html"));
