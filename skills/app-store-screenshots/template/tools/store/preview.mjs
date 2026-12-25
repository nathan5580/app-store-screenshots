// Make an App Preview solely from real app footage. Framed media is
// handled separately by the poster and portfolio renderers.
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, writeFile, readFile, link, rm } from "node:fs/promises";
import { dirname, resolve, join, extname } from "node:path";
import { parseArgs } from "node:util";
import { createHash } from "node:crypto";
import { editTimes, parseCuts, timeExpression, FPS } from "./timeline.mjs";

const {values: opts}=parseArgs({options:{
  source:{type:"string"},out:{type:"string"},cuts:{type:"string"},inspect:{type:"boolean"}
}});
if(!opts.source || (!opts.inspect&&(!opts.cuts||!opts.out)))
  throw Error("Use --source source.mov --inspect OR --source source.mov --cuts 2-8,10-23 --out new-video.mp4");
const source=resolve(opts.source);
const run=(bin,args)=>execFileSync(bin,args,{encoding:"utf8",timeout:1200000,maxBuffer:40e6});
const info=file=>JSON.parse(run("ffprobe",["-v","error","-show_streams","-show_format","-of","json",file]));
const meta=info(source);
const input=meta.streams.find(s=>s.codec_type==="video");
if(input?.width!==1320||input.height!==2868||meta.streams.filter(s=>s.codec_type==="video").length!==1)
  throw Error("Supply an original portrait recording from iPhone 17 Pro Max.");
const length=Number(input.duration);
if(!Number.isFinite(length)||length<15||length>900) throw Error("Use a source recording of 15 to 900 seconds.");
const frames=JSON.parse(run("ffprobe",["-v","error","-threads","2","-select_streams","v:0","-show_entries","frame=pts_time","-of","json",source])).frames;
const times=frames.map(f=>Number(f.pts_time)-Number(input.start_time));
if((input.nb_frames && times.length!==Number(input.nb_frames))||times[0]!==0) throw Error("Recording frame count or start time is inconsistent.");
if(opts.inspect) {
  console.log(times.length+" screen frames, "+length+" seconds. Holds longer than 0.4 seconds:");
  for(const [i,t] of times.entries()) if(times[i+1]-t>.4) console.log(t.toFixed(3)+" to "+times[i+1].toFixed(3));
  process.exit(0);
}
const dest=resolve(opts.out);
if(extname(dest).toLowerCase()!==".mp4") throw Error("Choose an .mp4 output file.");
const plan=parseCuts(opts.cuts,length);
const intervals=editTimes(times,plan.cuts);
if(new Set(intervals).size<12) throw Error("No usable movement in this selection.");
await mkdir(dirname(dest),{recursive:true});
const temp=await mkdtemp(join(dirname(dest),".preview-"));
const filter=join(temp,"native.vf"), output=join(temp,"movie.mp4");
try {
  // Map decoded frames to the edited timeline, then sample at 30 fps.
  // Keep the entire screen. The source and App Preview ratios differ by <0.3%.
  const graph=[
    "settb=expr=1/60000","setpts='"+timeExpression(intervals)+"'",
    "scale=886:1920:flags=lanczos:out_range=tv:out_color_matrix=bt709","setsar=1",
    "fps="+FPS+":start_time=0:round=near","tpad=stop_mode=clone:stop_duration=30","trim=end_frame="+plan.frames,
    "format=yuv420p"
  ].join(",");
  await writeFile(filter,graph);
  const aac=process.platform==="darwin" && run("ffmpeg",["-hide_banner","-encoders"]).includes("aac_at") ? "aac_at" : "aac";
  // A silent stereo track is intentional. Strip original audio and file metadata.
  run("ffmpeg",["-nostdin","-v","error","-xerror","-threads","2","-filter_threads","2","-i",source,
    "-f","lavfi","-i","anullsrc=r=48000:cl=stereo","-map","0:v:0","-map","1:a:0","-map_metadata","-1",
    "-/filter:v",filter,"-t",plan.duration.toFixed(6),"-r",String(FPS),"-fps_mode","cfr",
    "-c:v","libx264","-profile:v","high","-level:v","4.0","-pix_fmt","yuv420p","-preset","fast",
    // A single x264 worker stabilises VBV rate control across runs on the same toolchain.
    "-threads:v","1","-g","60","-b:v","11M","-minrate","11M","-maxrate","11M","-bufsize","22M",
    "-x264-params","nal-hrd=cbr:force-cfr=1","-colorspace","bt709","-color_trc","bt709","-color_primaries","bt709",
    "-c:a",aac,"-ac","2","-ar","48000","-b:a","256k","-movflags","+faststart",output]);
  const check=info(output),v=check.streams.find(s=>s.codec_type==="video"),a=check.streams.find(s=>s.codec_type==="audio");
  if(check.streams.length!==2||v?.codec_name!=="h264"||v.profile!=="High"||v.level!==40||v.pix_fmt!=="yuv420p"||
    v.field_order!=="progressive"||v.width!==886||v.height!==1920||v.avg_frame_rate!==FPS+"/1"||
    Number(v.nb_frames)!==plan.frames||!Number.isFinite(Number(v.bit_rate))||Number(v.bit_rate)<10000000||Number(v.bit_rate)>12000000||
    a?.codec_name!=="aac"||a.channels!==2||Number(a.sample_rate)!==48000||!Number.isFinite(Number(a.duration))||Math.abs(Number(a.duration)-plan.duration)>.08||
    Number(check.format.size)>500000000) throw Error("Output failed the App Preview checks. "+JSON.stringify([v,a]));
  run("ffmpeg",["-nostdin","-v","error","-xerror","-threads","2","-i",output,"-f","null","-"]);
  // link() is an atomic publish on the same volume and fails if a file exists.
  await link(output,dest);
  console.log(JSON.stringify({duration:plan.duration,cuts:plan.cuts,sourceFrames:times.length,
    video:[v.codec_name,v.profile,v.level,v.width,v.height,v.avg_frame_rate,v.nb_frames,v.bit_rate],
    audio:[a.codec_name,a.channels,a.sample_rate,a.bit_rate,"silent"],bytes:Number(check.format.size),
    sha256:createHash("sha256").update(await readFile(output)).digest("hex")},null,2));
} finally { await rm(temp,{recursive:true,force:true}); }
