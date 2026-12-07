(() => {
  const splash = document.getElementById('stage');
  const mount = () => {
    if (document.getElementById('orbital-sky-layer')) return;
    const layer=document.createElement('div');
    layer.id='orbital-sky-layer';
    layer.className='orbital-scene '+(splash?'orbital-splash-sky':'orbital-workspace-sky');
    layer.setAttribute('aria-hidden','true');
    const bodies=['spiral-galaxy','ring-system','inner-satellite','left-limb','lunar-foreground'];
    for(const cls of ['space-haze','far-stars',...bodies,'star-drift']){
      const item=document.createElement(cls==='far-stars'||cls==='star-drift'?'canvas':'div');
      item.className=cls;
      if(bodies.includes(cls)){
        const track=document.createElement('div');
        track.className='orbital-body-track';track.dataset.orbitalBody=cls;
        track.append(item);layer.append(track);
      }else layer.append(item);
    }
    (splash||document.body).prepend(layer);
    const saved=getComputedStyle(document.documentElement);
    let paintMoon=null;
    const motion=matchMedia('(prefers-reduced-motion:reduce)');
    const readyImages=['planet','lunar',splash?'galaxy':'galaxy-home'].map(name=>{
      const match=/^url\(["']?(.*?)["']?\)$/.exec(saved.getPropertyValue('--orbital-'+name).trim());
      if(!match)return Promise.resolve();
      const image=new Image();image.src=match[1];
      return image.decode().then(()=>{
        if(name==='lunar' && !splash)paintMoon=rotatingSurface(image);
      }).catch(()=>{});
    });
    Promise.all(readyImages).then(()=>{window.__orbitalSkyReady=true;});
    // Slide the crater texture along the curved limb. The outline stays fixed as the surface turns.
    function rotatingSurface(image){
      const width=image.naturalWidth,height=image.naturalHeight,strip=16;
      const atlas=document.createElement('canvas');
      atlas.width=2*width+strip;atlas.height=height;
      const source=atlas.getContext('2d');
      source.drawImage(image,0,0);
      source.save();source.translate(2*width,0);source.scale(-1,1);
      source.drawImage(image,0,0);source.restore();
      source.drawImage(image,0,0,strip,height,2*width,0,strip,height);
      const moon=layer.querySelector('.lunar-foreground'),surface=document.createElement('canvas');
      surface.className='lunar-surface';surface.width=width;surface.height=height;
      const c=surface.getContext('2d');
      const edgeAt=x=>{
        // The source plate's limb is at 6.8% height in the centre and 35% at its edges.
        const u=1-Math.abs(1-(x/width)%2),v=u*2-1;
        return height*(.068+.281*v*v+.004*v);
      };
      function draw(seconds){
        const shift=(seconds*width*.0028)%(2*width);
        c.resetTransform();c.clearRect(0,0,width,height);
        for(let x=0;x<width;x+=strip){
          const n=Math.min(strip,width-x),sx=(x-shift+2*width)%(2*width);
          const a=edgeAt(x)-edgeAt(sx),b=edgeAt(x+n)-edgeAt(sx+n);
          c.setTransform(1,(b-a)/n,0,1,x,a);
          c.drawImage(atlas,sx,0,n,height,0,0,n,height);
        }
      }
      draw(0);moon.append(surface);moon.dataset.rotating='';
      return draw;
    }
    let particles=[],renderStars=null,time=0;
    function stipple() {
      const rect=layer.getBoundingClientRect();
      if(!rect.width||!rect.height)return;
      const w=rect.width,h=rect.height,d=Math.min(1.6,devicePixelRatio||1);
      let seed=94123;
      const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
      for(const cvs of layer.querySelectorAll(':scope > canvas')){
        cvs.width=Math.round(w*d);cvs.height=Math.round(h*d);
        const c=cvs.getContext('2d');if(!c)continue;
        c.setTransform(d,0,0,d,0,0);
        const near=cvs.className==='star-drift';
        if(!near){
          // A low-contrast dusty band breaks up the smooth black space between the bodies.
          const haze=document.createElement('canvas');haze.width=180;haze.height=120;
          const hc=haze.getContext('2d'),pixels=hc.createImageData(180,120);
          const noise=(x,y)=>{
            const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
            const hash=(a,b)=>{const n=Math.sin(a*127.1+b*311.7)*43758.5453;return n-Math.floor(n);};
            const u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);
            return (hash(ix,iy)*(1-u)+hash(ix+1,iy)*u)*(1-v)+(hash(ix,iy+1)*(1-u)+hash(ix+1,iy+1)*u)*v;
          };
          for(let yy=0;yy<120;yy++)for(let xx=0;xx<180;xx++){
            const x=xx/180,y=yy/120,idx=4*(xx+180*yy),band=Math.exp(-Math.pow((x-.28+.19*y)/.22,2));
            const strata=noise(x*11+y*1.4,y*3.0)*.65+noise(x*24,y*8)*.24+noise(x*69,y*29)*.11;
            pixels.data[idx]=109;pixels.data[idx+1]=110;pixels.data[idx+2]=133;
            pixels.data[idx+3]=Math.max(0,(strata-.31)*27*band);
          }
          hc.putImageData(pixels,0,0);c.drawImage(haze,0,0,w,h);
        }
        if(near){
          const count=Math.min(125,Math.max(24,Math.round(w*h/12500)));
          particles=Array.from({length:count},(_,i)=>({
            x:random()*w,y:random()*h,phase:random()*2*Math.PI,
            speed:3+random()*4,r:.43+random()*.53,light:.22+random()*.40,
            glyph:!splash && i%5===2?'01370*9'[i%7]:null
          }));
          renderStars=seconds=>{
            c.clearRect(0,0,w,h);
            for(const p of particles){
              const y=((p.y-seconds*p.speed)%(h+12)+h+12)%(h+12)-6;
              const x=p.x+2.5*Math.sin(seconds*.12+p.phase);
              c.globalAlpha=p.light*(.65+.35*Math.sin(seconds*.95+p.phase));
              c.fillStyle=p.glyph?'#acb0c4':'#dcd9eb';
              if(p.glyph){
                c.font='6px Consolas,monospace';c.fillText(p.glyph,x,y);
              }else{
                c.beginPath();c.arc(x,y,p.r,0,Math.PI*2);c.fill();
              }
            }
            c.globalAlpha=1;
          };
          renderStars(time);continue;
        }
        const count=Math.min(670,Math.round(w*h/3900));
        for(let i=0;i<count;i++){
          const x=random()*w,y=random()*h,s=random(),bright=random();
          const alpha=.075+.37*bright*bright;
          c.fillStyle='rgba(218,219,236,'+alpha+')';
          c.beginPath();c.arc(x,y,.28+s*.42,0,Math.PI*2);c.fill();
          if(s>.982){c.fillStyle='rgba(195,186,228,.06)';c.fillRect(x-1.7,y-.45,3.4,.9);}
        }
      }
    }
    const ro=new ResizeObserver(stipple);ro.observe(layer);stipple();
    let timer=null,last=0;
    const tick=()=>{
      const now=performance.now();
      time+=(now-last)/1000;last=now;
      if(!layer.isConnected || layer.clientWidth===0)return;
      if(renderStars)renderStars(time);
      if(paintMoon)paintMoon(time);
    };
    function syncTimer(){
      if(timer!==null){clearInterval(timer);timer=null;}
      if(!document.hidden && !motion.matches){
        last=performance.now();timer=setInterval(tick,1000/18);
      }
    }
    document.addEventListener('visibilitychange',syncTimer);
    motion.addEventListener('change',syncTimer);
    syncTimer();
    if(!splash){
      // Keep the art behind the app even if the client replaces body children on navigation.
      const bodyObserver=new MutationObserver(()=>{
        if(!layer.isConnected && document.body)document.body.prepend(layer);
      });
      bodyObserver.observe(document.body,{childList:true});
    }
  };
  if(document.body)mount();else addEventListener('DOMContentLoaded',mount,{once:true});
})();
