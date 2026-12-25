import { colours } from "./decks.mjs";

function landscape(tone,focus) {
  const [, , ,sun,near,far,bridge,ink] = colours[tone];
  const moon = tone === "dusk";
  const disk = moon
    ? '<path d="M66 838a279 279 0 0 0 339 305A300 300 0 1 1 66 838Z" fill="'+sun+'"/>'
    : '<circle cx="1195" cy="1114" r="329" fill="'+sun+'"/>';
  const arcs = Array.from({length:6}, (_, i) => '<path transform="translate('+(-112+i*279)+' 0)" d="M0 2874V2712 A113 123 0 0 1 226 2712V2874Z" fill="black"/>').join("");
  const stations = focus === "network" || focus === "board" ?
    '<g fill="none" stroke="'+bridge+'" stroke-width="24" opacity=".8" stroke-linecap="round"><path d="M-45 990 L88 1123V1740Q88 1824 182 1824H512"/><path d="M1370 2021L1228 1879V1360L1050 1182"/><g fill="#fffdf3"><circle cx="88" cy="1360" r="34"/><circle cx="88" cy="1665" r="34"/><circle cx="1228" cy="1500" r="34"/><circle cx="1228" cy="1810" r="34"/></g></g>' :
    '<g stroke="'+ink+'" fill="none" stroke-linecap="round" stroke-width="7" opacity=".57"><path d="M21 931q26 0 38 20q11-20 38-20M86 864q21 0 30 16q9-16 30-16M111 1001q17 0 25 15q8-15 25-15"/></g>';
  return '<svg class="art" width="1320" height="2868" viewBox="0 0 1320 2868" xmlns="http://www.w3.org/2000/svg"><defs><mask id="viaduc"><rect width="1320" height="2868" fill="white"/>'+arcs+'</mask></defs>'+disk+
   '<path fill="'+near+'" d="M0 1523C387 1605 511 2057 815 1890C1013 1782 1074 1551 1320 1500V2868H0Z"/>'+
   '<path fill="'+far+'" d="M0 1841C341 1884 620 2284 945 2103C1113 2015 1174 2015 1320 1950V2868H0Z"/>'+stations+
   '<path fill="'+bridge+'" d="M0 2394Q53 2387 83 2344V2264A27 30 0 0 1 137 2264V2318Q221 2251 339 2301L1024 2330L1126 2388V2273A22 25 0 0 1 1170 2273V2330Q1208 2284 1231 2303V2198A34 37 0 0 1 1299 2198V2280L1320 2263V2455H0Z"/>'+
   '<path fill="'+bridge+'" d="M0 2445H1320V2868H0Z" mask="url(#viaduc)"/>'+
   '<path stroke="'+bridge+'" stroke-width="8" d="M0 2417H1320"/></svg>';
}

export function posterHTML(tone, focus) {
  if (!Object.hasOwn(colours,tone)) throw Error("Unknown palette: "+tone);
  const [a,b,c,,,,,ink]=colours[tone];
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    body{width:1320px;height:2868px;margin:0;position:relative;overflow:hidden;text-align:center;
      color:${ink};font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;
      background:linear-gradient(153deg,${a} 0%,${b} 45%,${c} 78%)}
    .art{position:absolute;inset:0;z-index:0}
    header{position:absolute;top:82px;height:86px;width:100%;display:flex;align-items:center;justify-content:center;gap:21px;
      letter-spacing:-.65px;font-size:56px;font-weight:745;line-height:1}
    header img{width:84px;height:84px;filter:drop-shadow(0 6px 12px #1225341b)}
    .headline{position:absolute;inset:205px 40px auto;height:280px;display:grid;place-items:center}
    h1{width:max-content;margin:0;font:inherit;font-weight:800;font-size:139px;letter-spacing:-.014em;line-height:1.02;white-space:pre}
    p{position:absolute;top:520px;left:50%;width:max-content;transform:translateX(-50%);margin:0;font-weight:510;
      font-size:53px;letter-spacing:-.004em;line-height:1.13}
    .device{position:absolute;left:50%;width:1026px;top:660px;transform:translateX(-50%);
      filter:drop-shadow(0 55px 58px rgba(6,23,36,.26)) drop-shadow(0 10px 18px rgba(7,22,32,.16))}
    </style></head><body>${landscape(tone,focus)}
    <header><img id="icon" alt=""><span></span></header>
    <div class="headline"><h1></h1></div><p></p><img alt="" class="device">
    </body></html>`;
}

export async function renderPoster(page,{tone,focus,heading,caption,device,brand,icon}) {
  await page.setContent(posterHTML(tone,focus));
  const result=await page.evaluate(async ({heading,caption,device,brand,icon})=>{
    const pick=s=>document.querySelector(s);
    pick("header span").textContent=brand;
    pick("h1").textContent=heading; pick("p").textContent=caption;
    pick(".device").src=device;pick("#icon").src=icon;
    await Promise.all([...document.images].map(el=>el.decode()));
    await document.fonts.ready;
    function fit(selector,limit,min){
      const el=pick(selector);
      let font=parseFloat(getComputedStyle(el).fontSize);
      while(el.getBoundingClientRect().width>limit && font>min) el.style.fontSize=--font+"px";
      const r=el.getBoundingClientRect();
      if(r.width>limit || r.left<40 || r.right>1280) throw Error(selector+" is too wide. Shorten this line.");
      return font;
    }
    const sizes=[fit("h1",1168,95),fit("p",1160,42)];
    const frame=pick(".device").getBoundingClientRect();
    const h=pick("h1").getBoundingClientRect(),p=pick("p").getBoundingClientRect();
    if(h.top<172 || h.bottom>=p.top || p.bottom+34>frame.top || frame.bottom>2820) throw Error("Type or device clipping.");
    return sizes;
  },{heading,caption,device,brand,icon});
  return {bytes:await page.screenshot({type:"png", animations:"disabled"}),sizes:result};
}
