// This scene is for web and portfolio use. App Store Connect previews use
// preview.mjs, which never draws a bezel, a background or anything over UI.
(() => {
  const canvas = document.querySelector("canvas");
  const ctx = canvas.getContext("2d", {alpha:false});
  const W=1920,H=1080;
  const images={},videos={};
  const clamp=x=>Math.min(1,Math.max(0,x));
  const ease=x=>clamp(x)**3*(10+clamp(x)*(-15+6*clamp(x)));
  const lerp=(a,b,t)=>a+(b-a)*t;
  const phase=(time,at,duration=1)=>ease((time-at)/duration);
  const stack=fn=>{ctx.save();fn();ctx.restore()};
  function rect(x,y,w,h,fill,r=0){
    ctx.fillStyle=fill;ctx.beginPath();
    if(r)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);
    ctx.fill();
  }
  function disk(x,y,r,colour){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=colour;ctx.fill();
  }
  function path(d,fill,stroke,width=1){
    const p=new Path2D(d);
    if(fill){ctx.fillStyle=fill;ctx.fill(p)}
    if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke(p)}
  }
  function mix(a,b,u){
    const rgb=parseInt(a.slice(1),16),other=parseInt(b.slice(1),16);
    return "#"+[16,8,0].map(n=>Math.round(lerp((rgb>>n)&255,(other>>n)&255,u)).toString(16).padStart(2,"0")).join("");
  }
  const themes=[
    ["#fff1c1","#ffcc90","#d6fcdf","#fffbdd","#52d1af","#1d9d9a","#103943","#122932"],
    ["#c9ffdf","#69e3cb","#74ddfb","#ffdf7b","#22b8a2","#117994","#0b3751","#0a2b3c"],
    ["#d9faff","#8ddff5","#8aaaf0","#fff8c4","#508ae8","#3c5bb7","#172450","#102c48"],
    ["#fff0a0","#ffc372","#ff8d8c","#fff6ca","#fa775e","#d14771","#501e47","#351f2d"],
    ["#ffd7a3","#ff989e","#c98feb","#fff1c7","#bf5a93","#793f8d","#342156","#2d1f39"],
    ["#e7d2ff","#f6d5f6","#beacf1","#fff3b9","#af80d2","#7946aa","#38295f","#271636"]
  ];
  function palette(t){
    let out=themes[0];
    for(const [i,at] of [2.4,7,12.4,19.5,23.2].entries()) out=out.map((c,k)=>mix(c,themes[i+1][k],phase(t,at,1.9)));
    return out;
  }

  function horizon(time,p){
    const sky=ctx.createLinearGradient(380,0,1470,H);
    [0,.62,1].forEach((value,i)=>sky.addColorStop(value,p[i]));
    rect(0,0,W,H,sky);
    const x=1640-Math.sin(time*.15)*114, y=369+98*Math.cos(time*.17);
    const glow=ctx.createRadialGradient(x,y,265,x,y,590);
    glow.addColorStop(0,p[3]+"9e");glow.addColorStop(.85,p[3]+"08");glow.addColorStop(1,p[3]+"00");
    rect(0,0,W,H,glow);disk(x,y,291,p[3]);
    // The hills and city move by different amounts as the traveller advances.
    stack(()=>{
      ctx.translate(-time*5,0);
      path("M-200 693 C150 590 318 854 692 814 C1010 780 1170 473 1458 594 C1770 722 1850 452 2250 431 V1240H-200Z",p[4]);
      ctx.translate(-time*8,0);
      path("M-230 673 C185 833 454 750 831 863 C1271 984 1366 654 1761 721 C2029 774 2164 581 2656 665 V1200H-230Z",p[5]);
    });
    // Hand-drawn swifts, over the station.
    stack(()=>{
      ctx.lineCap="round";
      const fly=(x,y,s,i)=>{
        const lift=7+10*Math.sin(3.75*time+i);
        stack(()=>{
          ctx.translate(x-16*time,y-6*Math.sin(time+i));ctx.scale(s,s);
          path("M-31 "+(-lift)+" Q-9 "+(-lift+3)+" 0 4 Q10 "+(-lift-2)+" 31 "+(-lift-4),null,p[7]+"92",4);
        });
      };
      fly(1210,133,.95,1);fly(1150,177,.67,0);fly(1247,199,.58,.5);
    });
    const city=p[6],light=p[3];
    stack(()=>{
      ctx.translate(-time*11,0);
      for(const [i,x] of [30,110,184,239,1140,1263,1384,1910,2058,2204,2253].entries()){
        const h=57+((i*71)%103);
        rect(x,913-h,32+(i%3)*7,h,city,19);
        rect(x-5,877-h/2,36,80,city,19);
      }
      for(const x of [930,2030]){
        stack(()=>{
          ctx.translate(x,918);
          path("M-125 2V-48H-74V-87H-67L-45 -209L-23 -87H-16V-42H6V-67H18V-118L41 -169L65 -118V-69H97V-32H116V2Z",city);
          for(let i=0;i<4;i++)rect(26+i*8,-106,4,10,light,2);
          disk(-45,-65,9,light);
          rect(-30,-25,93,32,city);
        });
      }
    });
    // A continuous viaduct. The sky is visible through each arch.
    for(let i=-1;i<10;i++){
      stack(()=>{
        ctx.translate(i*256-((time*18)%256),0);
        path("M-2 918 H258 V1084 H228 V1074 A100 105 0 0 0 28 1074 V1084 H-2Z",city);
      })
    }
    rect(-4,910,1928,7,city);rect(-4,890,1928,3,city);
    for(let i=-1;i<66;i++) rect(i*32-((time*18)%32),892,3,20,city);
    // Articulated city tram, independent wheels, doors, windows and overhead line.
    rect(0,799,W,2,city);
    for(let i=0;i<6;i++) {
      const px=i*450+110-((time*18)%450);
      rect(px,795,4,118,city);rect(px-20,799,25,4,city);
    }
    const tx=-216+((time*158+458)%2540);
    stack(()=>{
      ctx.translate(tx,838);
      ctx.lineJoin="round";
      path("M88 0 134 -19 103 -36H127",null,city,4);
      rect(10,-6,319,11,city,6);
      for(let j=0;j<3;j++){
        stack(()=>{
          ctx.translate(j*120,0);
          rect(0,0,117,65,light,13);
          rect(2,7,113,36,city,9);
          rect(0,45,117,10,"#f77053",3);
          if(j<2) rect(113,6,9,53,city,3);
          for(let i=0;i<4;i++){
            const wx=8+i*26;
            rect(wx,12,22,25,i===1?"#83d9db":"#c3fcf4",4);
            path("M"+(wx+3)+" 15h13l-13 13Z","#ffffff88");
          }
          rect(42,8,31,55,city,3);rect(46,12,10,41,"#83d9db",2);rect(59,12,10,41,"#83d9db",2);
          for(const wx of [22,95]){
            disk(wx,64,9,city);disk(wx,64,3,light);
          }
          if(j===2)disk(111,51,3.8,light);
        });
      }
    });
  }
  function type(text,x,y,size,weight,fill,kern=-.013,max=900) {
    ctx.fillStyle=fill;
    let n=size;
    const set=()=>{
      ctx.font=weight+" "+n+"px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif";
      ctx.letterSpacing=(kern*n)+"px";
    };
    set();
    while(ctx.measureText(text).width>max && n>22){n--;set()}
    ctx.fillText(text,x,y);
    return ctx.measureText(text).width;
  }
  const lines=[
    [0,"pair",["Du parking","au tram."],"Au Luxembourg",144],
    [3.1,"park",["Les places libres","d’un coup d’œil."],"Comparez la liste et le plan.",117],
    [8.05,"park",["Votre parking","relais."],"Retrouvez les P+R en un geste.",129],
    [13.35,"pair",["La suite,","avec Elo."],"Ouvrez les départs de l’arrêt voisin.",138],
    [17.25,"elo",["À quelle heure","partir ?"],"Le temps de marche est inclus.",132],
    [21.15,"elo",["Votre ligne,","arrêt par arrêt."],"Passez du tram au bus sur le plan.",124],
    [25.45,"pair",["Viaduc","ou Signal ?"],"Viaduc par défaut. À vous de choisir.",135]
  ];
  const boards={park:"Letz Park+",elo:"Elo"};
  function labels(t,p,i) {
    const [start,app,titles,description,size]=lines[i];
    const end=lines[i+1]?.[0]??32;
    const enter=i===0?1:phase(t,start-.08,.68);
    const exit=phase(t,end-.49,.46);
    if(enter<=0||exit>=1)return;
    const left=129,ink=p[7],rightBound=app==="pair"?755:1010;
    stack(()=>{
      ctx.globalAlpha=clamp(enter*(1-exit));
      ctx.translate(0,35*(1-enter)-43*exit);
      let x=left;
      for(const key of app==="pair"?["park","elo"]:[app]){
        const turn=i===lines.length-1 ? phase(t,27.18+(key==="elo" ? .12 : 0),.82) : 0;
        const icon=images[key+(turn>.5?"Signal":"Icon")];
        stack(()=>{
          ctx.shadowColor="#081d3d22";ctx.shadowOffsetY=6;ctx.shadowBlur=14;
          ctx.translate(x+40,181-10*Math.sin(turn*Math.PI));
          ctx.scale(Math.max(.03,Math.abs(Math.cos(turn*Math.PI))),1);
          ctx.drawImage(icon,-40,-40,80,80);
        });
        x+=99;
        x+=type(boards[key],x,198,45,715,ink,-.02,355)+42;
      }
      for(const [j,label] of titles.entries()){
        const unit=phase(t,start-.04+j*.065,.71);
        const y=402+j*141+(i===0?0:34*(1-unit));
        type(label,left-6,y,size,790,ink,-.024,rightBound);
      }
      type(description,left,638,43,550,ink,-.01,rightBound+4);
    });
  }
  function handset(x,y,height,angle,frame,content,fadeTo,mixValue=0) {
    const k=height/3000;
    stack(()=>{
      ctx.translate(x,y);ctx.rotate(angle*Math.PI/180);ctx.scale(k,k);
      ctx.translate(-735,-1500);
      stack(()=>{
        ctx.shadowColor="#15122753";ctx.shadowOffsetY=24;ctx.shadowBlur=40;
        rect(32,22,1406,2946,"#0a1116",240);
      });
      stack(()=>{
        ctx.beginPath();ctx.roundRect(75,66,1320,2868,174);ctx.clip();
        ctx.drawImage(content,75,66,1320,2868);
        if(fadeTo&&mixValue>0) {
          ctx.globalAlpha=mixValue;
          ctx.drawImage(fadeTo,75,66,1320,2868);
        }
      });
      ctx.drawImage(frame,0,0,1470,3000);
    });
  }
  function paint(time) {
    const tones=palette(time);
    horizon(time,tones);
    const parkFirst=phase(time,2.64,1.04), cross=phase(time,12.95,1.31);
    const firstElo=phase(time,16.9,1.14), icons=phase(time,24.94,1.22);
    const onlyPark=parkFirst-cross,onlyElo=firstElo-icons;
    const pair=1-onlyPark-onlyElo;
    const py=545+7*Math.sin(time*.93),ey=530+8*Math.sin(time*.91-.7);
    const parkX=1130+onlyPark*305+onlyElo*1130;
    const eloX=1586+onlyPark*714-onlyElo*145;
    // Render the passing handset first. Only the screen contents are captured UI.
    const park=()=>{
      const pic=time>24?images.parkChoose:time<3?images.parkHome:videos.park;
      handset(parkX,py,826*pair+950*onlyPark+710*onlyElo,-2.8*pair,images.parkFrame,pic,
        time<3?null:time<13.2?null:time<24?images.parkDetail:null,phase(time,13.2,.23));
    };
    const elo=()=>{
      let screen=time<10?images.eloHome:time<17.15?images.departures:videos.elo;
      let fade=null,u=0;
      if(time>=16.88&&time<17.5){
        screen=images.departures;fade=images.eloHome;u=phase(time,16.88,.59);
      }
      if(time>=25.17){
        fade=images.eloChoose;u=phase(time,25.17,.43);
      }
      handset(eloX,ey,879*pair+968*onlyElo+690*onlyPark,2.65*pair,images.eloFrame,screen,fade,u);
    };
    if(onlyPark>.1){elo();park()}else{park();elo()}
    lines.forEach((_,i)=>labels(time,tones,i));
  }

  function when(el,event) {
    return new Promise((ok,no)=>{
      const timer=setTimeout(()=>{clear();no(Error("Media timeout: "+event))},20000);
      function clear(){clearTimeout(timer);el.removeEventListener(event,on);el.removeEventListener("error",failed)}
      function on(){clear();ok()}
      function failed(){clear();no(Error("Failed to load local media"))}
      el.addEventListener(event,on);el.addEventListener("error",failed);
    });
  }
  window.prepare=async input=>{
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
    await document.fonts.ready;
    await Promise.all(Object.entries(input.images).map(async([name,src])=>{
      const img=new Image();img.src=src;await img.decode();images[name]=img;
    }));
    for(const [key,src] of Object.entries(input.videos)){
      const video=document.createElement("video");videos[key]=video;
      video.muted=true;video.preload="auto";video.playsInline=true;
      const loaded=when(video,"loadeddata");video.src=src;await loaded;
    }
  };
  window.renderTime=async(time,quality)=>{
    const seek=async (el,to)=>{
      if(Math.abs(el.currentTime-to)<.0008)return;
      const arrived=when(el,"seeked");el.currentTime=to;await arrived;
    };
    if(time>=3 && time<=13.55) await seek(videos.park,time-1.76);
    if(time>=17 && time<=25.8) await seek(videos.elo,Math.max(0,time-17.24));
    paint(time);
    return canvas.toDataURL("image/jpeg",quality).split(",")[1];
  };
})();
