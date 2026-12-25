// Production smoke test. All project reads AND writes are intercepted so a test
// never overwrites somebody's slides. Set TEST_CAPTURE to try a real PNG.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile,writeFile,access } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";
import next from "next";
import JSZip from "jszip";
import sharp from "sharp";
process.env.NEXT_TELEMETRY_DISABLED="1";
process.env.NODE_ENV="production";
const app=next({dev:false,hostname:"127.0.0.1"});
await app.prepare();
const server=createServer(app.getRequestHandler());
server.listen(0,"127.0.0.1");
await once(server,"listening");
const url="http://127.0.0.1:"+server.address().port;
const local=process.env.CHROME_PATH||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath=await access(local).then(()=>local).catch(()=>undefined);
let browser;
try {
  browser=await chromium.launch({executablePath,headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:940},acceptDownloads:true});
  page.setDefaultTimeout(42000);
  const errors=[], downloads=[];
  page.on("console",msg=>{ if(msg.type()==="error") console.log("web:",msg.text().slice(0,200)); });
  page.on("response",response=>{ if(response.url().endsWith("/api/store-png")) console.log("PNG",response.status()); });
  page.on("pageerror",error=>errors.push(error.message));
  page.on("download",download=>downloads.push(download));
  const project={schemaVersion:2,appName:"Proof",themeId:"clean-light",connectedCanvas:false,
    locales:["fr","de"],locale:"fr",device:"iphone",orientation:"portrait",appIcon:"",
    slidesByDevice:{iphone:[{id:"s_screen",layout:"device-bottom",
      label:{fr:"TRAJET",de:"FAHRT"},headline:{fr:"Partir à temps",de:"Pünktlich los"},
      screenshot:"/screenshots/{locale}/proof.png"}]}};
  await page.route("**/api/project",route=>route.fulfill({json:{ok:true,state:project}}));
  const testImage=process.env.TEST_CAPTURE ? await readFile(process.env.TEST_CAPTURE) :
    await sharp({create:{width:1320,height:2868,channels:3,background:"#11bf9b"}})
      .composite([{input:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1320" height="2868"><path fill="#123245" d="M0 0H1320V340L0 2468Z"/></svg>')}])
      .png().toBuffer();
  const second=await sharp(testImage).flop().png().toBuffer();
  let active=false,interrupt=true,accepted=0;
  await page.route("**/screenshots/*/proof.png",route=>{
    const de=route.request().url().includes("/de/");
    return route.fulfill({status:200,contentType:"image/png",body:de?active?second:Buffer.from("not PNG"):testImage});
  });
  await page.route("**/api/store-png",async route=>{
    if (interrupt && ++accepted===2) return route.fulfill({status:422,body:"Failure on purpose"});
    await route.continue();
  });
  const button=page.getByRole("button",{name:"Export bundle",exact:true});
  async function failure(reason){
    await button.click();
    await page.getByText(reason,{exact:false}).last().waitFor({state:"visible"});
    await button.waitFor({state:"visible"});
    assert.equal(downloads.length,0);
  }
  await page.goto(url);
  await failure("Missing or unreadable image");
  console.log("OK corrupt localization blocked before ZIP");
  active=true;
  await failure("Failure on purpose");
  console.log("OK no partial ZIP on slide failure and corrupt input retried");
  interrupt=false;
  const result=page.waitForEvent("download",{timeout:210000});
  await button.click();
  const download=await result;
  assert.equal(await download.failure(),null);
  const zip=await JSZip.loadAsync(await readFile(await download.path()),{checkCRC32:true});
  const files=Object.values(zip.files).filter(f=>!f.dir);
  assert.equal(files.length,8);
  const variants=new Map();
  for(const entry of files) {
    const [,w,h,locale]=/\/(\d+)x(\d+)\/(fr|de)\/01-device-bottom\.png$/.exec(entry.name)||[];
    assert.ok(locale,entry.name);
    const bytes=await entry.async("nodebuffer");
    const m=await sharp(bytes).metadata();
    assert.deepEqual([m.width,m.height,m.hasAlpha,m.space],[+w,+h,false,"srgb"]);
    assert.ok(["1320x2868","1284x2778","1206x2622","1125x2436"].includes(w+"x"+h));
    const pixels=await sharp(bytes).resize(60,130).raw().toBuffer();
    let colourful=0;
    for(let i=0;i<pixels.length;i+=3) if(Math.max(...pixels.subarray(i,i+3))-Math.min(...pixels.subarray(i,i+3))>60) colourful++;
    assert.ok(colourful>160,"Missing phone content: "+entry.name);
    if(w==="1320") variants.set(locale,pixels);
    if(process.env.TEST_OUTPUT && w==="1320" && locale==="fr") await writeFile(process.env.TEST_OUTPUT,bytes);
  }
  assert.equal(variants.size,2);
  assert.ok(!variants.get("fr").equals(variants.get("de")),"Stale locale captured");
  assert.equal(downloads.length,1);
  // A single transparent pixel may elude the browser thumbnail. The server
  // checks all pixels and must refuse it.
  const source=await sharp(testImage).resize(1320,2868).ensureAlpha().raw().toBuffer();
  source[3]=0;
  const alpha=await sharp(source,{raw:{width:1320,height:2868,channels:4}}).png().toBuffer();
  const bad=await fetch(url+"/api/store-png",{method:"POST",body:alpha,headers:{"Content-Type":"image/png"}});
  assert.equal(bad.status,422);
  assert.deepEqual(errors,[]);
  console.log("OK two locales × four iPhone sizes, opaque sRGB, full alpha verification, one complete ZIP");
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
  await app.close();
}
