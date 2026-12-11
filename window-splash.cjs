'use strict';
const path=require('node:path');
const fs=require('node:fs');

// Runs in the workspace renderer. The real sky takes over in the exact pose
// of the last opening frame before the native controls become visible.
function moveWorkspaceSky(pose,viewport,hubBounds,startTime,duration){
  const sky=document.querySelector('.orbital-workspace-sky');
  if(!sky || matchMedia('(prefers-reduced-motion:reduce)').matches)return 0;
  const roots=[...sky.querySelectorAll('[data-orbital-body]')];
  if(!roots.length)return 0;
  const sx=innerWidth/hubBounds.width,sy=innerHeight/hubBounds.height;
  const origin=sky.getBoundingClientRect();
  const delay=startTime-Date.now(), easing='cubic-bezier(.38,.02,.58,.99)';
  const animate=(element,frames,ms=duration,curve=easing)=>element.animate(frames,{
    duration:ms,delay,easing:curve,fill:'backwards'
  });
  let matched=0;
  for(const track of roots){
    const first=pose[track.dataset.orbitalBody],last=track.firstElementChild.getBoundingClientRect();
    if(!first || !last.width || !last.height){
      animate(track,[{opacity:0},{opacity:1}]);
      continue;
    }
    const scaleX=first.w*viewport.width*sx/last.width;
    const scaleY=first.h*viewport.height*sy/last.height;
    const x=(viewport.x-hubBounds.x+first.x*viewport.width)*sx-origin.left-scaleX*(last.left-origin.left);
    const y=(viewport.y-hubBounds.y+first.y*viewport.height)*sy-origin.top-scaleY*(last.top-origin.top);
    animate(track,[{transform:'matrix('+[scaleX,0,0,scaleY,x,y].join(',')+')'},{transform:'none'}]);
    matched++;
  }
  if(matched){
    for(const element of document.body.children){
      if(element===sky || !(element instanceof HTMLElement) || !element.getClientRects().length)continue;
      const opacity=getComputedStyle(element).opacity;
      animate(element,[{opacity:0},{opacity}],duration,'ease-in-out');
    }
  }
  return matched;
}

function installWindowSplash(loading,utils,electron,isEnabled,brandPath){
  if(typeof loading?.attachLoadingOverlay!=='function')return;
  const original=loading.attachLoadingOverlay;
  let shown=false;
  loading.attachLoadingOverlay=function(win,foreground,background,options){
    // 2.39 adds window-control options. Every native fallback must receive them intact.
    const native=()=>original.apply(this,arguments);
    if(shown || !isEnabled() || !utils.getLocalHubWindows().includes(win))return native();
    const hub=utils.getHubWebContents(win);
    if(!hub || !win.contentView)return native();
    const view=new electron.WebContentsView({webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
    const wc=view.webContents;
    let closed=false,loaded=false,started=false,timer=null,watch=null,probing=false;
    let ready=false,consecutive=0,handingOff=false;
    const state={pid:process.pid,window:win.id,host:hub.id,child:wc.id};
    const record=phase=>{
      try{
        const dir=path.join(process.env.LOCALAPPDATA,'AntigravityOrbital');
        fs.mkdirSync(dir,{recursive:true});
        fs.writeFileSync(path.join(dir,'splash.json'),JSON.stringify({...state,phase,at:new Date().toISOString()}));
      }catch{}
    };
    const layout=()=>{
      if(closed || win.isDestroyed() || wc.isDestroyed())return;
      const [width,height]=win.getContentSize();
      const customControls=options?.customWindowControls ?? utils.hasCustomWindowControls?.(win);
      const y=customControls?32:0;
      const rect={x:0,y,width,height:Math.max(0,height-y)};
      view.setBounds(rect);state.contentBounds=rect;state.windowBounds=win.getBounds();
    };
    const run=code=>wc.executeJavaScript(code).catch(()=>{});
    async function handoff(){
      if(closed || handingOff || !ready)return;
      handingOff=true;
      let matched=0,startTime=0;
      try{
        const pose=await run(`(() => {
          if(matchMedia('(prefers-reduced-motion:reduce)').matches)return null;
          const result={};
          for(const track of document.querySelectorAll('[data-orbital-body]')){
            const r=track.firstElementChild.getBoundingClientRect();
            if(r.width && r.height)result[track.dataset.orbitalBody]={x:r.left/innerWidth,y:r.top/innerHeight,w:r.width/innerWidth,h:r.height/innerHeight};
          }
          return result;
        })()`);
        const hubView=utils.getHubView?.(win),hubBounds=hubView?.getBounds(),viewport=view.getBounds();
        if(pose && hubBounds?.width && hubBounds.height){
          const clip=utils.getHubClipView?.(win);
          if(clip?.children.includes(hubView)){
            const outer=clip.getBounds();hubBounds.x+=outer.x;hubBounds.y+=outer.y;
          }
          startTime=Date.now()+100;
          const args=[pose,viewport,hubBounds,startTime,650].map(item=>JSON.stringify(item)).join(',');
          matched=await hub.executeJavaScriptInIsolatedWorld(4602,[{code:'('+moveWorkspaceSky.toString()+')('+args+')'}]);
        }
      }catch{}
      if(closed)return;
      state.movingBodies=matched||0;state.handoff=matched?startTime:Date.now();record('handoff');
      await run('window.orbitalFinish?.('+state.handoff+','+Boolean(matched)+')');
    }
    async function probe(){
      if(ready || closed || probing || hub.isDestroyed())return;
      if(!/^https:\/\/127\.0\.0\.1:\d+/.test(hub.getURL()))return;
      probing=true;
      try{
        const visible=await hub.executeJavaScriptInIsolatedWorld(4602,[{code:`(() => {
          const drawn=el=>!!(el && el.getClientRects().length && el.getBoundingClientRect().height>1);
          const interactive=el=>{
            if(!drawn(el))return false;
            const r=el.getBoundingClientRect();
            const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
            return el===hit || el.contains(hit);
          };
          // On first launch the workspace can already be mounted behind onboarding.
          const promptButtons=document.querySelectorAll('button,[role="button"],dialog[open] a,[aria-modal="true"] a');
          if([...promptButtons].some(el=>interactive(el) && (
            el.closest('dialog[open],[aria-modal="true"],[role="dialog"]') ||
            /^(?:sign in(?: with google)?|log in|continue|next|get started|try again|reconnect|使用 Google 账号登录|登录|继续|下一步|开始使用|重新连接|重试)$/i.test(el.textContent.trim())
          )))return true;
          if(!document.documentElement.hasAttribute('data-orbital-theme'))return false;
          const sky=document.querySelector('#orbital-sky-layer');
          if(sky && (!drawn(sky) || !window.__orbitalSkyReady))return false;
          const composer=[...document.querySelectorAll('[data-testid="agent-input-box"],.surface-composer,[contenteditable="true"]')].find(drawn);
          const panel=document.getElementById('orbital-dashboard');
          const home=drawn(panel) && drawn(panel.shadowRoot?.querySelector('[role="tab"]'));
          const chat=[...document.querySelectorAll('[data-testid="conversation-view"]')].some(drawn);
          if(!composer || !(home||chat))return false;
          return (home?[panel,composer]:[composer]).some(target=>{
            const r=target.getBoundingClientRect();
            const left=Math.max(0,r.left),right=Math.min(innerWidth,r.right),top=Math.max(0,r.top),bottom=Math.min(innerHeight,r.bottom);
            if(right-left<3 || bottom-top<3)return false;
            const hit=document.elementFromPoint((left+right)/2,top+Math.min(24,(bottom-top)/2));
            return !!hit && (target===hit || target.contains(hit) || hit.getRootNode()?.host===target);
          });
        })()`}]);
        consecutive=visible?consecutive+1:0;
        if(consecutive>=2 && !closed){
          ready=true;state.workspaceReady=Date.now();record('workspace-ready');
          if(loaded)run('window.orbitalHubReady?.()');
        }
      }catch{consecutive=0;}
      finally{probing=false;}
    }
    const close=()=>{
      if(closed)return;
      closed=true;clearTimeout(timer);clearInterval(watch);
      hub.off('did-finish-load',probe);
      if(!win.isDestroyed()){
        win.off('resize',layout);win.off('show',play);win.off('closed',close);
        try{win.contentView.removeChildView(view);}catch{}
      }
      if(!wc.isDestroyed())wc.close();
      state.finished=Date.now();record('removed');
    };
    function play(){
      if(closed || started || !loaded || !win.isVisible())return;
      started=true;state.started=Date.now();layout();record('playing');
      if(ready)run('window.orbitalHubReady?.()');
      run('window.startOrbitalSplash?.()');
      clearTimeout(timer);timer=setTimeout(()=>{
        if(!closed && !ready)run('window.orbitalSlowLoad?.()');
      },22000);
    }
    try{
      shown=true;
      view.setBackgroundColor('#00000000');
      win.contentView.addChildView(view);layout();
      wc.setWindowOpenHandler(()=>({action:'deny'}));
      wc.on('will-navigate',e=>e.preventDefault());
      win.on('resize',layout);win.on('show',play);win.once('closed',close);
      hub.on('did-finish-load',probe);
      watch=setInterval(probe,135);
      wc.on('console-message',(_e,...args)=>{
        const text=typeof args[0]==='object'?args[0]?.message:args[1];
        if(text==='orbital-splash:handoff')void handoff();
        if(text==='orbital-splash:finished')close();
      });
      wc.once('did-finish-load',()=>{loaded=true;play();});
      wc.once('render-process-gone',close);
      wc.loadFile(path.join(__dirname,'splash.html'),{query:{mark:brandPath||''}}).catch(close);
      timer=setTimeout(()=>{if(!loaded)close();},15000);
      record('attached');
    }catch(err){
      close();
      return native();
    }
  };
}
module.exports={installWindowSplash};
