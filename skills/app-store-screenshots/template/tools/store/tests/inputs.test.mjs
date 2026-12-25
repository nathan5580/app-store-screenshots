import test from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { publishOnce, reviewedCut } from "../inputs.mjs";

async function sandbox(t) {
  const temp = await mkdtemp(join(tmpdir(), "studio-tests-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  return temp;
}

test("a cut is tied to the exact recording, even when duration and file size match", async t => {
  const dir = await sandbox(t), file = join(dir, "source.mov");
  await writeFile(file, "recording-a");
  const approved = await reviewedCut(file, "0-10,15-21", 28);
  assert.equal(approved.frames, 480);
  assert.deepEqual(await reviewedCut(file, approved.cuts, 28, approved), approved);
  await assert.rejects(reviewedCut(file, "0-17", 28, approved), /changed/);
  await writeFile(file, "recording-b");
  await assert.rejects(reviewedCut(file, approved.cuts, 28, approved), /changed/);
});

test("a failure late in a render publishes neither an incomplete ZIP nor staging files", async t => {
  const dir = await sandbox(t), release = join(dir, "edition");
  await assert.rejects(publishOnce(release, async stage => {
    await writeFile(join(stage, "AppStore.zip"), "partial");
    throw Error("encoding interrupted");
  }), /interrupted/);
  assert.deepEqual(await readdir(dir), []);
  await publishOnce(release, stage => writeFile(join(stage, "AppStore.zip"), "verified"));
  await assert.rejects(publishOnce(release, () => assert.fail("must not rerun")), /Existing path/);
  assert.equal(await readFile(join(release, "AppStore.zip"), "utf8"), "verified");
});

test("a second writer cannot replace an edition built concurrently", async t => {
  const dir = await sandbox(t), release = join(dir, "edition");
  await assert.rejects(publishOnce(release, async stage => {
    await writeFile(join(stage, "Studio.html"), "second");
    await publishOnce(release, other => writeFile(join(other, "Studio.html"), "first"));
  }), /Existing path/);
  assert.deepEqual(await readdir(dir), ["edition"]);
  assert.equal(await readFile(join(release, "Studio.html"), "utf8"), "first");
});
