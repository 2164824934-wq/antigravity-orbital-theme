'use strict';
(() => {
  const stage=document.getElementById('stage');
  const canvas=stage.querySelector(':scope > canvas');
  const ctx=canvas.getContext('2d');
  const mark=new Path2D(new URLSearchParams(location.search).get('mark') || 'M30 146Q48 121 61 80Q76 30 90 30Q105 30 120 80Q133 121 150 146Q153 154 145 150Q129 141 117 124Q103 103 90 101Q76 102 63 121Q48 143 35 150Q27 153 30 146Z');
  const paths=[
    [[-655,460],[-480,260],[-209,184],3.15,'213,195,255'],
    [[-410,560],[-265,435],[-204,148],2.8,'207,218,255'],
    [[-62,565],[61,408],[-180,91],1.25,'245,203,230'],
    [[644,470],[443,320],[-85,62],.67,'210,191,248'],
    [[500,504],[397,244],[84,41],-.08,'231,224,255']
  ];
  const clamp=n=>Math.max(0,Math.min(1,n));
  const smooth=n=>{n=clamp(n);return n*n*(3-2*n);};
  const ease=(a,b,t)=>smooth((t-a)/(b-a));
  const orbit=(a,r=1)=>{
    const x=Math.cos(a)*148*r,y=Math.sin(a)*23*r;
    return [.897*x+.442*y,-.442*x+.897*y-8];
  };
  function point(p,t){
    const end=orbit(p[3],1.08);
    if(t>=.67){const k=clamp((t-.67)/.33);return orbit(p[3]+2.9*k,1.08-.08*k);}
    const a=clamp(t/.67),v=1-a;
    return [0,1].map(i=>v*v*v*p[0][i]+3*v*v*a*p[1][i]+3*v*a*a*p[2][i]+a*a*a*end[i]);
  }
  function trace(fn,lo,hi,steps,color,width,blur=0){
    if(hi<=lo)return;
    ctx.beginPath();ctx.moveTo(...fn(lo));
    for(let i=1;i<=steps;i++)ctx.lineTo(...fn(lo+(hi-lo)*i/steps));
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';ctx.lineCap='round';
    ctx.shadowColor=color;ctx.shadowBlur=blur;ctx.stroke();ctx.shadowBlur=0;
  }
  function glint(x,y,r,rgb,a){
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'rgba(255,251,255,'+a+')');
    g.addColorStop(.23,'rgba('+rgb+','+a*.45+')');g.addColorStop(1,'rgba('+rgb+',0)');
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  function frame(t){
    const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(2,window.devicePixelRatio||1);
    if(canvas.width!==Math.round(w*d) || canvas.height!==Math.round(h*d)){
      canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
    }
    if(!w||!h)return;
    ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
    const s=Math.min(h/900,w/665);
    ctx.translate(w*.5,h*.446);ctx.scale(s,s);
    for(let j=0;j<paths.length;j++){
      const p=paths[j],n=(t-.37-j*.07)/1.72;
      if(n<=0||n>=1.23)continue;
      const head=clamp(n),tail=Math.max(0,n-.25),alpha=ease(0,.14,n)*(1-ease(.93,1.23,n));
      if(tail>=head)continue;
      const fn=v=>point(p,v);
      for(let k=0;k<9;k++){
        const a=tail+(head-tail)*k/9,b=tail+(head-tail)*(k+1)/9;
        trace(fn,a,b,7,'rgba('+p[4]+','+alpha*(k+1)/9+')',.55+.095*k,2);
      }
      glint(...fn(head),9,p[4],alpha*.95);
    }
    const arc=ease(1.26,2.24,t),flare=1-ease(2.05,2.98,t);
    if(arc>0){
      const alpha=ease(1.25,1.72,t)*(.51+.44*flare);
      const bloom=ease(1.53,2.05,t)*(1-ease(2.24,2.88,t));
      if(bloom>.001){
        for(const [radius,start,span] of [[.95,2.85,4.78],[1.035,4.86,4.21],[1.09,.25,3.44]]){
          const phase=start+.62*(t-1.64);
          const path=v=>orbit(v,radius);
          trace(path,phase,phase+span*arc,72,'rgba(173,142,242,'+(.32*bloom)+')',5,7);
          trace(path,phase,phase+span*arc,72,'rgba(228,210,255,'+(.8*bloom)+')',1.65,3);
        }
      }
      trace(v=>orbit(v),Math.PI,Math.PI+Math.PI*2*arc,144,'rgba(213,196,255,'+alpha+')',.85+1.4*flare,1.2+7*flare);
      if(arc>.92)glint(...orbit(3.0+(t-2.05)*.33),9,'227,208,255',.82+.1*Math.cos(t*1.1));
    }
    const logo=ease(1.91,2.78,t);
    const outline=ease(1.52,1.84,t)*(1-ease(2.02,2.49,t));
    if(logo>0 || outline>0){
      ctx.save();ctx.translate(-70,-70+4*(1-logo));ctx.scale(.78,.78);
      if(outline>0){
        ctx.strokeStyle='rgba(208,187,246,'+outline*.64+')';ctx.lineWidth=1.6;ctx.stroke(mark);
      }
      ctx.globalAlpha=logo;
      const grad=ctx.createLinearGradient(60,28,112,151);
      grad.addColorStop(0,'#fcf7ff');grad.addColorStop(.54,'#e4d0f7');grad.addColorStop(1,'#a28acc');ctx.fillStyle=grad;ctx.fill(mark);ctx.restore();
    }
    const text=ease(2.34,3.15,t);
    if(text>0){
      ctx.save();ctx.globalAlpha=text;ctx.scale(1.045,1);ctx.font='500 75px "Segoe UI",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
      const grad=ctx.createLinearGradient(-182,98,185,140);grad.addColorStop(0,'#f3eef8');grad.addColorStop(.58,'#e2d7ef');grad.addColorStop(1,'#c3aadf');
      ctx.fillStyle=grad;ctx.shadowColor='rgba(195,160,246,.45)';ctx.shadowBlur=9;ctx.fillText('Antigravity',0,135+5*(1-text));ctx.restore();
    }
  }
  let started=false,hostReady=false,requested=false,finishing=false,startedAt=0,skipOnReady=false;
  let fallbackTimer,lastPaint=0;
  const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
  window.orbitalFinish=(startTime,movingSky)=>{
    if(finishing)return;
    finishing=true;clearTimeout(fallbackTimer);
    setTimeout(()=>{
      stage.classList.add(movingSky?'leaving':'simple-exit');
      setTimeout(()=>console.info('orbital-splash:finished'),movingSky?630:reduced?110:235);
    },Math.max(0,startTime-Date.now()));
  };
  function animate(now){
    if(finishing)return;
    const t=(now-startedAt)/1000;
    if(!lastPaint || !reduced && (t<3.3 || now-lastPaint>=32)){
      frame(reduced?3.5:t);lastPaint=now;
    }
    if(!requested && (skipOnReady || t>(reduced ? .75 : 4.30)) && hostReady){
      requested=true;
      console.info('orbital-splash:handoff');
      fallbackTimer=setTimeout(()=>window.orbitalFinish(Date.now(),false),1200);
    }
    requestAnimationFrame(animate);
  }
  window.startOrbitalSplash=()=>{
    if(started || finishing)return;
    started=true;stage.classList.add('running');startedAt=performance.now();requestAnimationFrame(animate);
  };
  window.orbitalHubReady=()=>{hostReady=true;};
  window.orbitalSlowLoad=()=>{document.getElementById('waiting').hidden=false;};
  window.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!document.getElementById('waiting').hidden)window.orbitalFinish(Date.now(),false);else skipOnReady=true;}});
  stage.addEventListener('click',()=>{skipOnReady=true;});
  document.querySelector('#waiting button').addEventListener('click',()=>window.orbitalFinish(Date.now(),false));
})();
