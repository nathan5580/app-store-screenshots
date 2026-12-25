// Run only on a simulator dedicated to store screenshots. Never erases it,
// touches a physical device or signs in to an Apple account.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { open, mkdir, copyFile, readdir, rename, writeFile } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import { inspectCapture } from "./frames.mjs";
import { deckFor } from "./decks.mjs";

const {values: opts} = parseArgs({options:{
  app:{type:"string"}, bundle:{type:"string"}, out:{type:"string"}, companion:{type:"string"},
  locale:{type:"string",default:"fr-FR"}, sim:{type:"string"}, record:{type:"boolean"}
}});
const ids = {elo:"lu.n8.elo",letzpark:"NathanWilcke.LuxembourgLiveParking"};
const languages={"fr-FR":"Français","de-DE":"Deutsch","en-US":"English","en-GB":"English","pt-PT":"Português"};
const id = ids[opts.app], lang = languages[opts.locale];
if (!Object.hasOwn(ids,opts.app) || !opts.bundle || !opts.sim || !opts.out || !Object.hasOwn(languages,opts.locale))
  throw Error("Use --app elo|letzpark --bundle PATH.app --sim UDID --locale fr-FR --out NEW_FOLDER [--record]");
deckFor(opts.app, opts.locale); // Fail before touching the simulator if copy is missing.
const sim = opts.sim, bundle=resolve(opts.bundle), out=resolve(opts.out);
const run=(bin,args,timeout=180000)=>execFileSync(bin,args,{encoding:"utf8",timeout,maxBuffer:16000000}).trim();
const ctl=(...args)=>run("xcrun",["simctl",...args]);
const name=run("/usr/bin/plutil",["-extract","CFBundleIdentifier","raw",join(bundle,"Info.plist")]);
if(name!==id) throw Error("Wrong app bundle. Expected "+id);
const transfer=Boolean(opts.companion);
if (transfer && (opts.app!=="letzpark" || opts.locale!=="fr-FR" ||
    run("/usr/bin/plutil",["-extract","CFBundleIdentifier","raw",join(resolve(opts.companion),"Info.plist")])!==ids.elo)) {
  throw Error("Use --companion /Elo.app with Letz Park+ and fr-FR.");
}
const devices=Object.values(JSON.parse(ctl("list","devices","available","-j")).devices).flat();
const device=devices.find(d=>d.udid===sim);
if(!device?.deviceTypeIdentifier?.endsWith(".iPhone-17-Pro-Max") || device.state!=="Booted")
  throw Error("Boot a dedicated iPhone 17 Pro Max simulator and supply its UDID.");
const folder=dirname(fileURLToPath(import.meta.url));
const yaml=join(folder,"flows",transfer?"transfer.yaml":opts.app+".yaml");
await mkdir(dirname(out),{recursive:true});
await mkdir(out); // refuse to clobber any prior captures or recordings
const staging=join(out,"pending");
await mkdir(staging);
const expected=opts.app==="elo"?["home","network","bus","board","icons","night"]:["home","network","ride","detail","icons"];
if(transfer) expected.push("departures","return");
const previous=ctl("ui",sim,"appearance").toLowerCase().includes("dark")?"dark":"light";
const args=["-AppleLanguages","("+opts.locale.split("-")[0]+")","-AppleLocale",opts.locale.replace("-","_")];
if(opts.app==="elo") args.push("--design-fixture","--design-state","scheduled");
else args.push("-hasCompletedOnboarding","YES","-uiTestHideTips","-selectedLanguage",lang,"-showETA","NO","-parkingFilterOption","Live");
async function runMaestro(){
  const env={...process.env,MAESTRO_CLI_NO_ANALYTICS:"1",MAESTRO_DRIVER_STARTUP_TIMEOUT:process.env.MAESTRO_DRIVER_STARTUP_TIMEOUT||"420000"};
  const task=spawn("maestro",["--device",sim,"test",yaml,"--test-output-dir",out,"--debug-output",out],{env,stdio:"inherit"});
  const [code]=await once(task,"close");
  if(code!==0) throw Error("Capture flow failed. Review the Maestro log before retrying in a new directory.");
}
async function shoot(){
  if(!opts.record) return runMaestro();
  const log=await open(join(out,"record.log"),"wx");
  const recorder=spawn("xcrun",["simctl","io",sim,"recordVideo","--codec=h264","--mask=ignored",join(out,"source.mov")],{stdio:["ignore",log.fd,log.fd]});
  const stopped=once(recorder,"exit");
  try {
    await runMaestro();
    await delay(1200);
  } finally {
    if(recorder.exitCode===null) recorder.kill("SIGINT");
    const [exit]=await stopped;
    await log.close();
    if(exit!==0) throw Error("Recording failed. Inspect record.log.");
  }
}
try {
  for (const app of Object.values(ids)) {
    const stop=spawnSync("xcrun",["simctl","terminate",sim,app],{encoding:"utf8",timeout:30000});
    if (stop.error) throw stop.error;
    if (stop.status && !/code=3\)|found nothing to terminate|not running|no such process/i.test(stop.stderr))
      throw Error("Failed to stop "+app+": "+stop.stderr);
  }
  ctl("install",sim,bundle);
  ctl("ui",sim,"appearance","light");
  ctl("status_bar",sim,"override","--time",(transfer||opts.app==="elo")?"17:03":"09:41",
      "--wifiMode","active","--wifiBars","3","--cellularMode","active","--cellularBars","4",
      "--batteryState","discharging","--batteryLevel","100");
  if(transfer) {
    ctl("install",sim,resolve(opts.companion));
    console.log(ctl("launch",sim,ids.elo,"-AppleLanguages","(fr)","-AppleLocale","fr_LU","--design-fixture","--design-state","scheduled"));
    await delay(3500);
  }
  console.log(ctl("launch",sim,id,...args));
  await shoot();
  const names=(await readdir(out,{recursive:true})).filter(s=>s.includes("/takeScreenshot/"));
  if(opts.app==="elo") {
    ctl("ui",sim,"appearance","dark");
    await delay(2200);
    ctl("io",sim,"screenshot",join(staging,"night.png"));
  }
  const manifest={app:opts.app,locale:opts.locale,bundleIdentifier:id,device:device.name,model:"iPhone 17 Pro Max",
    provenance:transfer?"Live parking feed, Elo with labelled demonstration timetables":opts.app==="elo"?"Real UI with clearly labelled demonstration timetables":"Live parking feed at capture time",
    captured:new Date().toISOString(),images:{}};
  for (const key of expected) {
    const dest=join(staging,key+".png");
    if(key!=="night") {
      const match=names.filter(s=>s.endsWith("/takeScreenshot/"+key+".png"));
      if(match.length!==1) throw Error("Expected one native capture of "+key+", got "+match.length);
      await copyFile(join(out,match[0]),dest);
    }
    const {digest}=await inspectCapture(dest);
    if(Object.values(manifest.images).includes(digest)) throw Error("Duplicate capture: "+key);
    manifest.images[key]=digest;
  }
  await writeFile(join(staging,"capture.json"),JSON.stringify(manifest,null,2)+"\n");
  await rename(staging,join(out,"raw"));
  console.log("Validated "+expected.length+" native screens. Inspect map labels and language before rendering.");
} finally {
  ctl("status_bar",sim,"clear");
  ctl("ui",sim,"appearance",previous);
}
