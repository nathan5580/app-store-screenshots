// Simulator recordings use variable rate timestamps and may start with a
// minute-long hold. Naively applying fps can lose all the gestures when the
// decoder compensates for a discontinuity. Anchor to actual presentation times.
export const FPS=30;
export function parseCuts(value, limit){
  if(!Number.isFinite(limit)||limit<=0) throw Error("Invalid source duration.");
  let last=0;
  const cuts=(value||"").split(",").map(str=>{
    const found=/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(str.trim());
    if(!found) throw Error("Supply --cuts start-end,start-end in seconds.");
    const start=Number(found[1]), end=Number(found[2]);
    if(start<last||end<=start||end>limit+0.001)
      throw Error("Use increasing, non-overlapping cuts inside this recording ("+limit+" s).");
    last=end;
    return {start,end};
  });
  const duration=cuts.reduce((d,{start,end})=>d+end-start,0);
  const frames=Math.round(duration*FPS);
  if(frames<15*FPS||frames>30*FPS) throw Error("App previews must be 15 to 30 seconds long after cutting.");
  return {cuts,frames,duration:frames/FPS};
}

// Collapse discarded gaps to a single timestamp. fps chooses the last frame
// at each boundary, even if a cut lies in the middle of a static hold.
export function editTimes(input,cuts){
  if(input.length<2||input.length>60000||input.some((t,i)=>!Number.isFinite(t)||t<0||(i&&input[i-1]>t)))
    throw Error("Missing, excessive or nonmonotone source timestamps.");
  return input.map(t=>Math.round(cuts.reduce((d,{start,end})=>d+Math.max(0,Math.min(end,t)-start),0)*60000));
}

// One binary lookup per frame. A script avoids shell argument limits and
// keeps original frame times, including natural pauses, precise to 1/60 ms.
export function timeExpression(stamps,from=0,to=stamps.length){
  if(to<=from) throw Error("No frames to encode.");
  if(stamps[from]===stamps[to-1]) return String(stamps[from]);
  const mid=(from+to)>>1;
  return "if(lt(N,"+mid+"),"+timeExpression(stamps,from,mid)+","+timeExpression(stamps,mid,to)+")";
}
