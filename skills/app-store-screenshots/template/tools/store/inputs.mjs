// An edit selection belongs to a specific recording, never just a filename.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { join, dirname } from "node:path";
import { parseCuts } from "./timeline.mjs";

export async function fileDigest(file) {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest("hex");
}

export async function reviewedCut(file, cuts, duration, existing) {
  const { frames } = parseCuts(cuts, duration);
  const sha256 = await fileDigest(file);
  if (existing && (existing.sha256 !== sha256 || existing.frames !== frames))
    throw Error("The recording or selection changed. Review the shots and select cuts again: " + file);
  return { cuts, frames, sha256 };
}

// Render alongside the destination so publication is a single same-volume
// rename. A unique staging directory also prevents stale files from leaking in.
async function assertAbsent(target) {
  try { await lstat(target); }
  catch (error) { if (error.code === "ENOENT") return; throw error; }
  throw Error("Choose a new destination. Existing path: " + target);
}

export async function publishOnce(destination, build) {
  await mkdir(dirname(destination), { recursive: true });
  await assertAbsent(destination);
  const staging = await mkdtemp(join(dirname(destination), ".studio-"));
  try {
    await build(staging);
    await assertAbsent(destination);
    await rename(staging, destination);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
}
