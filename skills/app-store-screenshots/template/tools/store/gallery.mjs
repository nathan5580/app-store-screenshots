// An offline approval sheet. Images and previews are review copies only.
import { readFile,mkdir,mkdtemp,rm,writeFile,link } from "node:fs/promises";
import { dirname,join,resolve,extname } from "node:path";
import { parseArgs } from "node:util";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { sha256 } from "./frames.mjs";

const {values:args}=parseArgs({options:{
  root:{type:"string"},out:{type:"string"},icons:{type:"string"},
}});
if(!args.root || !args.out || extname(args.out)!==".html")
  throw Error("Use --root AppStore --out NEW.html [--icons /icon-composer/renders]");
const folder=dirname(fileURLToPath(import.meta.url)),dest=resolve(args.out),root=resolve(args.root);
const release=join(folder,"mobility.json");
execFileSync(process.execPath,[join(folder,"bundle.mjs"),"--check","--plan",release,"--root",root],{stdio:"inherit"});
const config=JSON.parse(await readFile(release,"utf8"));
const uri=(mime,bytes)=>"data:"+mime+";base64,"+bytes.toString("base64");
const data={};
await mkdir(dirname(dest),{recursive:true});
const tmp=await mkdtemp(join(dirname(dest),".gallery-"));
try {
  for (const {folder:name,locale,report} of config.decks){
    const doc=JSON.parse(await readFile(join(root,"Controles",report+".json"),"utf8"));
    const group=data[name]??={decks:{},icons:{}};
    const cards=group.decks[locale]=[];
    for (const shot of doc.screens) {
      const png=await readFile(join(root,name,locale,shot.file));
      if(sha256(png)!==shot.sha256) throw Error("Image changed during assembly.");
      const web=await sharp(png).resize(800).webp({quality:90,effort:4,smartSubsample:true}).toBuffer();
      cards.push({src:uri("image/webp",web),title:shot.heading.replace("\n"," "),caption:shot.caption});
    }
    if(args.icons && !group.icons.Viaduc) {
      for(const design of ["01-Viaduc","02-Signal"]) {
        const original=join(args.icons,design+"-"+name+"-Light.png");
        const web=await sharp(original).resize(132).toColourspace("srgb").webp({quality:94,alphaQuality:100}).toBuffer();
        group.icons[design.slice(3)]=uri("image/webp",web);
      }
    }
  }
  for(const {folder:name,locale,report} of config.previews){
    const file=join(root,"Apercus",name+"-"+locale+".mp4");
    const doc=JSON.parse(await readFile(join(root,"Controles",report+".json"),"utf8"));
    const target=join(tmp,name+".mp4");
    execFileSync("ffmpeg",["-nostdin","-xerror","-v","error","-threads","2","-i",file,"-an","-map_metadata","-1","-filter_threads","2",
      "-vf","scale=640:1390:flags=lanczos,setsar=1,format=yuv420p","-c:v","libx264","-threads","3","-preset","fast",
      "-crf","20","-movflags","+faststart",target]);
    data[name].clip=uri("video/mp4",await readFile(target));
    data[name].duration=Math.round(doc.duration);
  }
  const template=await readFile(join(folder,"gallery.html"),"utf8");
  const file=join(tmp,"index.html");
  await writeFile(file,template.replace("__REVIEW_DATA__",()=>JSON.stringify(data).replaceAll("<","\\u003c")));
  await link(file,dest);
  console.log("Created offline review in",dest);
} finally { await rm(tmp,{recursive:true,force:true}); }
