import sharp from "sharp";
import { chromium } from "playwright";
import { basename, join, resolve, dirname } from "node:path";
import { parseArgs } from "node:util";
import { readFile, mkdir, writeFile, rename, access, rm } from "node:fs/promises";
import { deckFor } from "./decks.mjs";
import { inspectCapture, loadFrame, deviceImage, sha256, WIDTH, HEIGHT } from "./frames.mjs";
import { renderPoster } from "./posters.mjs";

const {values: opts}=parseArgs({options:{
  app:{type:"string"},locale:{type:"string",default:"fr-FR"},raw:{type:"string"},
  icon:{type:"string"},out:{type:"string"},frames:{type:"string"}
}});
if(!opts.app || !opts.raw || !opts.out || !opts.icon)
  throw Error("Use --app elo|letzpark --raw /captures/raw --icon /AppIconImage.png --locale fr-FR --out NEW_FOLDER [--frames DIR]");
const plan=deckFor(opts.app,opts.locale);
const frame=await loadFrame(plan.finish, opts.frames);
const dest=resolve(opts.out), temp=dest+".building-"+process.pid;
async function exists(file) {
  try { await access(file); return true; } catch(err) { if(err.code==="ENOENT") return false; throw err; }
}
if(await exists(dest)) throw Error("Output already exists. Choose a new folder to keep previous exports intact.");
const manifestFile=join(opts.raw,"capture.json");
const source=await exists(manifestFile)?JSON.parse(await readFile(manifestFile,"utf8")):null;
if(source && (source.app!==opts.app || source.locale!==opts.locale)) throw Error("Capture metadata does not match app and locale.");
const verified=new Map();
for(const [key] of plan.screens){
  const file=join(opts.raw,key+".png");
  const {digest}=await inspectCapture(file);
  if(source && source.images[key]!==digest) throw Error("Capture changed after verification: "+file);
  if([...verified.values()].includes(digest)) throw Error("Duplicate screen: "+key);
  verified.set(key,digest);
}
const pack=bytes=>"data:image/png;base64,"+bytes.toString("base64");
const icon=await sharp(opts.icon).resize(180,180,{fit:"contain"}).toColourspace("srgb").png().toBuffer();
const report={app:opts.app,locale:opts.locale,model:"iPhone 17 Pro Max",frame:frame.name,frameDigest:frame.digest,
  screenshotSize:[WIDTH,HEIGHT],captured:source?.captured,source:source?.provenance||"Provided iPhone screens, visual review required",screens:[]};
await mkdir(dirname(dest),{recursive:true});
await mkdir(temp);
let browser, published=false;
try {
  await mkdir(join(temp,"screenshots"));
  await mkdir(join(temp,"web"));
  const localChrome=process.env.CHROME_PATH||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser=await chromium.launch({executablePath: await exists(localChrome)?localChrome:undefined,headless:true});
  const page=await browser.newPage({viewport:{width:WIDTH,height:HEIGHT},deviceScaleFactor:1,reducedMotion:"reduce",offline:true});
  for(const [i,[key,tone,heading,caption]] of plan.screens.entries()){
    const raw=await readFile(join(opts.raw,key+".png"));
    const digest=sha256(raw);
    if(verified.get(key)!==digest) throw Error("Input was modified while exporting: "+key);
    const device=await deviceImage(raw,frame);
    if(i===0) {
      for(const size of [1470,1280,640]){
        await sharp(device).resize({width:size}).webp({quality:90,alphaQuality:96,effort:4})
          .toFile(join(temp,"web",size===1470?"device.webp":"device-"+size+".webp"));
      }
    }
    const {bytes,sizes}=await renderPoster(page,{tone,focus:key,heading,caption,device:pack(device),brand:plan.name,icon:pack(icon)});
    const file=String(i+1).padStart(2,"0")+"-"+key+".png";
    const storeImage=await sharp(bytes).toColourspace("srgb").removeAlpha().png({compressionLevel:7}).toBuffer();
    const meta=await sharp(storeImage).metadata();
    if(meta.width!==WIDTH || meta.height!==HEIGHT || meta.hasAlpha || meta.format!=="png" || meta.space!=="srgb")
      throw Error("Invalid final dimensions or colour channels: "+file);
    await writeFile(join(temp,"screenshots",file),storeImage);
    report.screens.push({file,heading,caption,source:basename(key+".png"),inputDigest:digest,sha256:sha256(storeImage),sizes});
    console.log("OK",opts.app,opts.locale,file,sizes);
  }
  if(report.screens.length!==plan.screens.length) throw Error("Incomplete deck.");
  await writeFile(join(temp,"manifest.json"), JSON.stringify(report,null,2)+"\n");
  if(await exists(dest)) throw Error("Another session created the target.");
  await rename(temp,dest);
  published=true;
} finally {
  await browser?.close();
  if (!published) await rm(temp,{recursive:true,force:true});
}
