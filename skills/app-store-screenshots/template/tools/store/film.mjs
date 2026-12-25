// Optional landscape film for the portfolio. It is intentionally kept out
// of the App Store bundle. Feed native clips and real Icon Composer renders.
import { readFile,mkdir,mkdtemp,writeFile,rm,link,access } from "node:fs/promises";
import { dirname,join,resolve,extname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { execFileSync,spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright";
import sharp from "sharp";
import { loadFrame,inspectCapture,sha256 } from "./frames.mjs";

const {values:args}=parseArgs({options:{
  root:{type:"string"},out:{type:"string"},icons:{type:"string"},parking:{type:"string"},elo:{type:"string"},
  transfer:{type:"string"},frames:{type:"string"},proof:{type:"boolean"},
}});
if(!args.root||!args.out||!args.icons||!args.elo||!args.parking||!args.transfer||
    extname(args.out)!==(args.proof?".jpg":".mp4"))
  throw Error("Use --root AppStore --parking parkFR/raw --elo eloFR/raw --transfer linkFR/raw --icons renders --out film.mp4 or --proof --out sheet.jpg");
const folder=dirname(fileURLToPath(import.meta.url)),dest=resolve(args.out),root=resolve(args.root);
const uri=(bytes,type="image/png")=>"data:"+type+";base64,"+bytes.toString("base64");
const readJSON=async file=>JSON.parse(await readFile(file,"utf8"));
const readPNG=async (base,name,app)=>{
  const capture=await readJSON(join(base,"capture.json"));
  const {raw,digest}=await inspectCapture(join(base,name+".png"));
  if(capture.app!==app||capture.locale!=="fr-FR"||capture.images[name]!==digest)
    throw Error("Invalid recording or changed screen: "+name);
  return uri(raw);
};
const exists=path=>access(path).then(()=>true).catch(err=>{if(err.code==="ENOENT")return false;throw err});
if(await exists(dest))throw Error("Choose a fresh path for the film.");
const images={},videos={};
for(const [key,name,tone,base,app] of [
  ["park","LetzPark","Deep Blue",args.parking,"letzpark"],
  ["elo","Elo","Cosmic Orange",args.elo,"elo"]
]){
  const frame=await loadFrame(tone,args.frames);
  images[key+"Frame"]=uri(frame.bytes);
  images[key+"Home"]=await readPNG(base,"home",app);
  images[key+"Choose"]=await readPNG(base,"icons",app);
  for (const [label,ref] of [["Icon","01-Viaduc"],["Signal","02-Signal"]]) {
    const bytes=await sharp(join(args.icons,ref+"-"+name+"-Light.png")).resize(180).toColourspace("srgb").png().toBuffer();
    images[key+label]=uri(bytes);
  }
  const doc=await readJSON(join(root,"Controles",key+"Film.json"));
  const file=await readFile(join(root,"Apercus",name+"-fr-FR.mp4"));
  if(sha256(file)!==doc.sha256) throw Error("Changed preview: "+name);
  videos[key]=uri(file,"video/mp4");
}
images.parkDetail=await readPNG(args.parking,"detail","letzpark");
images.departures=await readPNG(args.transfer,"departures","letzpark");
const chrome=process.env.CHROME_PATH||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser=await chromium.launch({executablePath:await exists(chrome)?chrome:undefined,headless:true});
await mkdir(dirname(dest),{recursive:true});
const tmp=await mkdtemp(join(dirname(dest),".film-"));
let encoder;
try{
  const page=await browser.newPage({offline:true,viewport:{width:1920,height:1080}});
  await page.setContent('<!doctype html><meta charset="utf-8"><canvas width="1920" height="1080"></canvas>');
  await page.addScriptTag({path:join(folder,"motion.js")});
  await page.evaluate(payload=>window.prepare(payload),{images,videos});
  const jpeg=async t=>Buffer.from(await page.evaluate(t=>window.renderTime(t,.98),t),"base64");
  if(args.proof){
    const sheet=join(tmp,"proof.jpg"),cells=[];
    const times=[0,3.8,6,9.2,12.95,15.8,18.75,22.55,24,26.8,28.6,29.3];
    for(const [i,t] of times.entries()){
      const input=await sharp(await jpeg(t)).resize(640,360).png().toBuffer();
      cells.push({input,top:Math.floor(i/3)*366,left:(i%3)*646});
    }
    await sharp({create:{width:1932,height:1458,channels:3,background:"#f7f8f6"}}).composite(cells).jpeg({quality:94}).toFile(sheet);
    await link(sheet,dest);
  } else {
    const file=join(tmp,"film.mp4");
    const fps=30,total=fps*29.5;
    encoder=spawn("ffmpeg",["-nostdin","-v","error","-xerror","-threads","2","-f","image2pipe","-framerate",String(fps),"-c:v","mjpeg","-i","pipe:0","-an",
      "-filter_threads","2","-vf","scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p",
      "-c:v","libx264","-profile:v","high","-level:v","4.1","-threads","3","-preset","fast","-crf","16","-g","60",
      "-colorspace","bt709","-color_trc","bt709","-color_primaries","bt709","-movflags","+faststart",file],
      {stdio:["pipe","ignore","inherit"]});
    const exit=once(encoder,"close");
    for(let i=0;i<total;i++) {
      if(encoder.exitCode!==null) throw Error("Encoder failure.");
      if(!encoder.stdin.write(await jpeg(i/fps))) await once(encoder.stdin,"drain");
      if(i%90===0)console.log("Rendered",i,"of",total);
    }
    encoder.stdin.end();
    if((await exit)[0]!==0) throw Error("Error writing the film.");
    const meta=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-of","json",file],{encoding:"utf8"})).streams;
    if(meta.length!==1||Number(meta[0].nb_frames)!==total||meta[0].width!==1920||meta[0].height!==1080) throw Error("Incomplete film");
    execFileSync("ffmpeg",["-v","error","-xerror","-threads","2","-i",file,"-f","null","-"]);
    await link(file,dest);
  }
  console.log("Finished",dest);
}finally{
  if(encoder&&encoder.exitCode===null) encoder.kill("SIGINT");
  await browser.close();await rm(tmp,{recursive:true,force:true});
}
