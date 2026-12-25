import sharp from "sharp";
import { readFile, access } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import { createHash } from "node:crypto";

export const WIDTH = 1320, HEIGHT = 2868;
export function sha256(bytes) { return createHash("sha256").update(bytes).digest("hex"); }
sharp.concurrency(2);
sharp.cache({ memory: 48, files: 10, items: 32 });

export async function inspectCapture(file) {
  const raw = await readFile(file);
  const image = sharp(raw, { failOn: "warning", limitInputPixels: 24e6 });
  const { width, height, format, pages, hasAlpha } = await image.metadata();
  if (width !== WIDTH || height !== HEIGHT || format !== "png" || (pages || 1) !== 1)
    throw Error(file + " needs a portrait 1320 × 2868 iPhone PNG. Got " + width + " × " + height + " " + format);
  if (hasAlpha && !(await image.stats()).isOpaque) throw Error(file + " has transparent pixels.");
  const { data: px } = await image.clone().resize(180, 391).toColourspace("srgb")
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let different = 0, edges = 0, all = 0;
  // Skip the system bars. An empty launch screen with only the clock is not a capture.
  for (let y = 33; y < 367; y++) for (let x = 5; x < 174; x++) {
    const n = (y * 180 + x) * 4;
    if (px[n + 3] < 253) throw Error(file + " has transparent content.");
    if (Math.max(...[0,1,2].map(c => Math.abs(px[n+c] - px[33*180*4+c]))) > 18) different++;
    if (Math.max(...[0,1,2].map(c => Math.abs(px[n+c] - px[n+4+c]))) > 23) edges++;
    all++;
  }
  if (different / all < .04 || edges / all < .007) throw Error(file + " looks blank or still loading.");
  return { raw, digest: sha256(raw), edges: +(edges / all).toFixed(4) };
}

const frames = new Map();
export async function loadFrame(colour, dir = process.env.FRAMEIT_DIR || join(homedir(), ".fastlane/frameit/latest")) {
  if (!["Deep Blue","Cosmic Orange","Silver"].includes(colour)) throw Error("Unknown device finish.");
  const name = "Apple iPhone 17 Pro Max " + colour + ".png";
  if (frames.has(join(dir,name))) return frames.get(join(dir,name));
  const file = join(dir,name);
  try { await access(file); } catch { throw Error("Missing " + name + " in " + dir + ". Install the Frameit device frames or set FRAMEIT_DIR."); }
  const bytes = await readFile(file);
  const img = sharp(bytes);
  const { data, info } = await img.clone().ensureAlpha().raw().toBuffer({resolveWithObject: true});
  if (info.width !== 1470 || info.height !== 3000 || info.channels !== 4)
    throw Error("Unexpected iPhone 17 Pro Max frame geometry.");
  const alpha = (x,y) => data[(y*info.width + x)*4 + 3];
  const left=75, top=66;
  if (alpha(735, 570) > 5 || alpha(55, 1400) < 225 || alpha(2, 2) > 20 || alpha(1415, 1400) < 225)
    throw Error("This frame does not have the expected transparent display and bezel.");
  // The actual frame is placed above the entire native screen, including the island.
  // Clip only the outer corners that could otherwise extend beyond the metal rim.
  const mask = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1320" height="2868"><rect width="1320" height="2868" rx="174" fill="white"/></svg>');
  const frame = { name, bytes, mask, left, top, digest: sha256(bytes) };
  frames.set(file, frame);
  return frame;
}

export async function deviceImage(raw, frame) {
  const content = await sharp(raw).toColourspace("srgb").composite([{input:frame.mask,blend:"dest-in"}]).png().toBuffer();
  return sharp({create:{width:1470,height:3000,channels:4,background:{r:0,g:0,b:0,alpha:0}}})
    .composite([{input:content,left:frame.left,top:frame.top},{input:frame.bytes,left:0,top:0}])
    .png({compressionLevel:5}).toBuffer();
}
