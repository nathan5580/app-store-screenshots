import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, rm, access, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { inspectCapture, loadFrame, WIDTH, HEIGHT, sha256 } from "../frames.mjs";
import { deckFor, colours } from "../decks.mjs";
import { editTimes, parseCuts, timeExpression } from "../timeline.mjs";

const temporary=async t=>{
  const dir=await mkdtemp(join(tmpdir(),"store-proofs-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
};
const screen=async()=>{
  const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1320" height="2868">'+
    '<rect width="1320" height="2868" fill="#cdf2fe"/>'+
    Array.from({length:27},(_,i)=>'<path d="M56 '+(i*100+80)+'h824v42H56z" fill="#162233"/>').join("")+'</svg>');
  return sharp(svg).removeAlpha().png().toBuffer();
};
test("five captions per locale with explicit order, copy and colours",()=>{
  for(const [app,locale] of [...["fr-FR","en-GB","de-DE"].map(l=>["elo",l]),...["fr-FR","en-US","pt-PT","de-DE"].map(l=>["letzpark",l])]){
    const deck=deckFor(app,locale);
    assert.deepEqual(deck.screens.map(s=>s[0]),app==="elo"?["home","network","board","night","icons"]:["home","network","ride","detail","icons"]);
    for(const [,tone,title,subtitle] of deck.screens){
      assert.ok(colours[tone]);
      assert.equal(title.split("\n").length,2);
      assert.ok(subtitle.length>5);
    }
  }
  assert.throws(()=>deckFor("elo","pt-PT"),/No caption/);
  assert.throws(()=>deckFor("__proto__","fr-FR"),/Unknown/);
  assert.throws(()=>deckFor("letzpark","constructor"),/No caption/);
});

test("blank launch screens, malformed PNGs, wrong devices and alpha fail closed",async t=>{
  const dir=await temporary(t),file=join(dir,"capture.png");
  await writeFile(file,"<html>not an image</html>");
  await assert.rejects(inspectCapture(file));
  for (const [width,colour,error] of [[320,"#222",/1320/],[WIDTH,"#fff",/blank/],[WIDTH,"#0000",/transparent/]]){
    await sharp({create:{width,height:HEIGHT,channels:4,background:colour}}).png().toFile(file);
    await assert.rejects(inspectCapture(file),error);
  }
  await writeFile(file,await screen());
  const proof=await inspectCapture(file);
  assert.equal(proof.digest,sha256(await readFile(file)));
  assert.ok(proof.edges>.007);
});

test("missing and misaligned physical frames are rejected",async t=>{
  const dir=await temporary(t);
  await assert.rejects(loadFrame("Silver",dir),/Missing/);
  await assert.rejects(loadFrame("anything else",dir),/Unknown/);
  const file=join(dir,"Apple iPhone 17 Pro Max Silver.png");
  await sharp({create:{width:1470,height:3000,channels:4,background:"#fff"}}).png().toFile(file);
  await assert.rejects(loadFrame("Silver",dir),/transparent display/);
});

test("cut boundaries, source duration and App Preview length are enforced",()=>{
  for(const cuts of ["", "8-7","90-110","10-20,18-25","0-14","15-46","Infinity-8","0-4,9-nine"]){
    assert.throws(()=>parseCuts(cuts,100));
  }
  assert.equal(parseCuts("5-20",60).frames,450);
  assert.equal(parseCuts("0-10,15-35",60).frames,900);
  assert.throws(()=>editTimes([0,5,4],[]),/timestamps/);
  assert.throws(()=>editTimes([0,NaN],[]),/timestamps/);
});

test("long simulator holds do not overwrite later gestures",()=>{
  const {cuts,frames}=parseCuts("94-99,102-115",136.1);
  assert.equal(frames,540);
  const stamps=editTimes([0,7.61,94.3,96.2,97.1,100,102.2,115,130],cuts);
  assert.deepEqual(stamps,[0,0,18000,132000,186000,300000,312000,1080000,1080000]);
  assert.equal(timeExpression([0,0,0]),"0");
  assert.equal(timeExpression([0,0,12,24]),"if(lt(N,2),0,if(lt(N,3),12,24))");
});

async function invoke(name, ...args){
  const task=spawn(process.execPath,["tools/store/"+name+".mjs",...args]);
  let err="";
  task.stderr.on("data",b=>err+=b.toString());
  const [code]=await once(task,"close");
  assert.notEqual(code,0);
  return err;
}
test("a mismatched source, repeated slide or wrong locale cannot produce a partial export",async t=>{
  const dir=await temporary(t),dest=join(dir,"out");
  // A geometric test fixture is used only to exercise preflight. It is never exported.
  const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1470" height="3000"><path fill-rule="evenodd" d="M35 44h1400v2900H35ZM75 66h1320v2868H75Z"/></svg>');
  await sharp(svg).png().toFile(join(dir,"Apple iPhone 17 Pro Max Cosmic Orange.png"));
  const native=await screen();
  for(const key of ["home","network"]) await writeFile(join(dir,key+".png"),native);
  const args=["--app","elo","--raw",dir,"--icon",join(dir,"home.png"),"--out",dest,"--frames",dir];
  assert.match(await invoke("render",...args),/Duplicate screen/);
  const manifest=join(dir,"capture.json");
  await writeFile(manifest,JSON.stringify({app:"elo",locale:"fr-FR",images:{home:"bad"}}));
  assert.match(await invoke("render",...args),/changed after verification/);
  await writeFile(manifest,JSON.stringify({app:"elo",locale:"de-DE"}));
  assert.match(await invoke("render",...args),/does not match/);
  await assert.rejects(access(dest));
  assert.ok(!(await readdir(dir)).some(f=>f.includes(".building-")));
  await writeFile(dest,"keep");
  assert.match(await invoke("render",...args),/already exists/);
  assert.equal(await readFile(dest,"utf8"),"keep");
});
