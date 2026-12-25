// Assemble exactly the marketing files in the release plan after a full
// second read. Nothing in Controles, no raw capture and no hidden file is sent.
import { readFile,mkdir,mkdtemp,writeFile,link,rm,readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve,dirname,join,extname } from "node:path";
import { parseArgs } from "node:util";
import JSZip from "jszip";
import sharp from "sharp";
import { deckFor } from "./decks.mjs";
import { WIDTH,HEIGHT,sha256 } from "./frames.mjs";

const {values:opts}=parseArgs({options:{
  root:{type:"string"},out:{type:"string"},plan:{type:"string"},check:{type:"boolean"},
}});
if(!opts.root||!opts.plan||(!opts.check&&!opts.out)||opts.out&&extname(opts.out)!==".zip")
  throw Error("Use --plan tools/store/mobility.json --root AppStore --out NEW_FILE.zip (or --check).");
const root=resolve(opts.root),config=JSON.parse(await readFile(opts.plan,"utf8"));
const zip=new JSZip(), seen=new Set(),provenance=new Set();
const slug=field=>{
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(field||"")) throw Error("Invalid app, report name or locale.");
  return field;
};
const report=key=>readFile(join(root,"Controles",slug(key)+".json"),"utf8").then(JSON.parse);
// Keep capture dates in the ZIP so re-rendering a reviewed set on the
// same machine does not change it simply because a minute passed.
const captured=new Map();
function add(path,bytes,digest,date){
  if(zip.file(path)||seen.has(digest)) throw Error("Duplicate file or rendered image: "+path);
  if(sha256(bytes)!==digest) throw Error("File changed after export: "+path);
  seen.add(digest);
  if(!opts.check) zip.file(path,bytes,{date,createFolders:false});
}
let posters=0,videos=0;
if(!config.decks?.length) throw Error("An empty release is not valid.");
for(const entry of config.decks){
  const doc=await report(entry.report),folder=slug(entry.folder)+"/"+slug(entry.locale);
  const design=deckFor(entry.app,entry.locale);
  const date=doc.captured===undefined?undefined:new Date(doc.captured);
  if(date && !Number.isFinite(date.getTime())) throw Error("Invalid capture date: "+folder);
  captured.set(folder,date);
  if(doc.locale!==entry.locale||doc.app!==entry.app||!doc.frame.includes(design.finish)||doc.screens.length!==design.screens.length)
    throw Error("Unexpected language, identity or screen count: "+folder);
  const names=(await readdir(join(root,folder))).filter(name=>name.toLowerCase().endsWith(".png"));
  if(names.length!==design.screens.length) throw Error("Unexpected extra or missing PNG in "+folder);
  for(const [i,[key,,heading,caption]] of design.screens.entries()){
    const item=doc.screens[i];
    const expected=String(i+1).padStart(2,"0")+"-"+key+".png";
    const path=folder+"/"+expected;
    if(item.file!==expected||heading!==item.heading||caption!==item.caption||item.source!==key+".png")
      throw Error("Caption or screen list differs from design: "+path);
    if(!/^[a-f0-9]{64}$/.test(item.inputDigest)||provenance.has(item.inputDigest))
      throw Error("Missing or repeated source capture: "+path);
    provenance.add(item.inputDigest);
    const bytes=await readFile(join(root,path));
    const meta=await sharp(bytes).metadata();
    if(meta.format!=="png"||meta.width!==WIDTH||meta.height!==HEIGHT||meta.hasAlpha||meta.space!=="srgb")
      throw Error("Invalid PNG size or channels: "+path);
    add(path,bytes,item.sha256,date);posters++;
  }
  console.log("OK",folder,design.screens.length,"originals");
}
for(const film of config.previews||[]){
  const doc=await report(film.report);
  if(doc.capture!==undefined && (doc.capture!==film.capture || !/^[a-f0-9]{64}$/.test(doc.sourceDigest)))
    throw Error("Source recording mismatch: "+film.report);
  if(!config.decks.some(d=>d.folder===film.folder&&d.locale===film.locale))
    throw Error("No matching screenshot set for preview.");
  const path="Apercus/"+slug(film.folder)+"-"+slug(film.locale)+".mp4";
  const file=join(root,path),bytes=await readFile(file);
  const streams=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-of","json",file],{encoding:"utf8"})).streams;
  const v=streams.find(s=>s.codec_type==="video"),a=streams.find(s=>s.codec_type==="audio");
  if(streams.length!==2||v?.codec_name!=="h264"||v.width!==886||v.height!==1920||v.avg_frame_rate!=="30/1"||
    v.profile!=="High"||v.level!==40||v.pix_fmt!=="yuv420p"||v.field_order!=="progressive"||
    !Number.isFinite(doc.duration)||!Number.isFinite(Number(v.duration))||!Number.isFinite(Number(v.bit_rate))||
    Number(v.duration)<15||Number(v.duration)>30||Math.abs(Number(v.duration)-doc.duration)>.04||
    Number(v.nb_frames)!==Math.round(doc.duration*30)||
    Number(v.bit_rate)<10000000||Number(v.bit_rate)>12000000||
    a?.codec_name!=="aac"||Number(a.sample_rate)!==48000||a.channels!==2||
    !Number.isFinite(Number(a.duration))||Math.abs(Number(a.duration)-doc.duration)>.08||bytes.length>500000000)
    throw Error("Invalid video or audio: "+path);
  add(path,bytes,doc.sha256,captured.get(film.folder+"/"+film.locale));videos++;
  console.log("OK",path,doc.duration.toFixed(2)+"s");
}
if(!opts.check){
  const dir=dirname(resolve(opts.out));
  await mkdir(dir,{recursive:true});
  const tmp=await mkdtemp(join(dir,".ready-")),file=join(tmp,"review.zip");
  try{
    await writeFile(file,await zip.generateAsync({type:"nodebuffer",compression:"STORE"}));
    const test=await JSZip.loadAsync(await readFile(file),{checkCRC32:true});
    if(Object.values(test.files).filter(item=>!item.dir).length!==posters+videos)
      throw Error("ZIP count mismatch.");
    await link(file,resolve(opts.out));
  } finally { await rm(tmp,{recursive:true,force:true}); }
}
console.log("Validated",posters,"PNGs and",videos,"previews.",opts.check?"No file created.":"ZIP verified.");
