'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const localNode = fs.readFileSync(path.join(__dirname, 'node-path.txt'), 'utf8').trim();
function readStats(query) {
  return new Promise((resolve,reject) => {
    execFile(localNode, [path.join(__dirname,'stats.cjs'),String(query.days),String(query.workspace||'all')],
      {windowsHide:true, timeout:9500, maxBuffer:2000000}, (err,out) => {
        if (err) return reject(err);
        try { resolve(JSON.parse(out)); } catch (e) {reject(e);}
      });
  });
}

const world = 4602;
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const localConfig = path.join(os.homedir(), '.gemini', 'config', 'config.json');
const diagnostic = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'AntigravityOrbital', 'status.json');
let lastDiagnostic = '';
function status(fields) {
  const summary = {pid:process.pid, ...fields};
  const signature = JSON.stringify(summary);
  if (signature === lastDiagnostic) return;
  try {
    fs.mkdirSync(path.dirname(diagnostic), {recursive:true});
    fs.writeFileSync(diagnostic, JSON.stringify({...summary, at:new Date().toISOString()}));
    lastDiagnostic = signature;
  } catch {}
}
function enabled() {
  try {return JSON.parse(fs.readFileSync(localConfig,'utf8').replace(/^\uFEFF/,'')).plugins?.['orbital-startup']?.enabled === true;}
  catch {return false;}
}
function localPage(wc) {
  try {
    const u = new URL(wc.getURL());
    return u.protocol === 'https:' && u.hostname === '127.0.0.1' && Number(u.port)>0;
  } catch {return false;}
}
const run = (wc, code) => wc.executeJavaScriptInIsolatedWorld(world,[{code}]);

function start(utils, electron, loading) {
  if (start.active) return;
  start.active = true;
  // Use the mark shipped by the user's installed desktop client.
  let brandPath='';
  try {
    const overlay=fs.readFileSync(path.join(electron.app.getAppPath(),'dist','loadingOverlay.js'),'utf8');
    const logo=overlay.match(/<svg\b[^>]*\bclass="logo"[^>]*>([\s\S]*?)<\/svg>/i);
    brandPath=logo?.[1].match(/<path\b[^>]*?\sd="([Mm][MmZzLlHhVvCcSsQqTtAaEe\d.,+\-\s]{1,4096})"/)?.[1]||'';
  } catch { /* The theme also has its own fallback mark. */ }
  require('./window-splash.cjs').installWindowSplash(loading,utils,electron,enabled,brandPath);
  const states = new Map();
  const active = () => utils.getLocalHubWindows().map(w => utils.getHubWebContents(w)).filter(Boolean);
  const permitted = wc => !wc.isDestroyed() && localPage(wc) && active().includes(wc);
  const layers=['planet','lunar','galaxy','galaxy-home'].map(name=>{
    const data=fs.readFileSync(path.join(__dirname,name+'.webp')).toString('base64');
    return '--orbital-'+name+':url("data:image/webp;base64,'+data+'")';
  });
  const layerVariables=':root{'+layers.join(';')+'}\n';
  const inspection = `(() => {
    const panel=document.getElementById('orbital-dashboard');
    return {home:!!document.querySelector('[data-testid="home-greeting"]'),dashboard:!!panel,
      tabs:panel?.shadowRoot?.querySelectorAll('[role="tab"]').length || 0,
      conversation:!!document.querySelector('[data-testid="conversation-view"]'),
      modelControl:!!document.querySelector('[data-testid="model-selector-trigger"]'),
      composer:!!document.querySelector('[data-testid="agent-input-box"],.surface-composer,[contenteditable="true"]'),
      themed:!!document.querySelector('[data-orbital-theme],#orbital-dashboard,[data-orbital-surface]'),
      nativeQuotaGroups:document.querySelector('#ag-context-meter')?.shadowRoot?.querySelectorAll('.quota-pool-card').length||0};
  })()`;

  async function apply(wc, state) {
    if (state.pending || state.applied || !permitted(wc) || !enabled()) return;
    state.pending = true;
    const epoch = state.epoch;
    try {
      // Electron applies the stylesheet in this WebContents; no page CSP or security settings are changed.
      const key = await wc.insertCSS(layerVariables+read('theme.css')+'\n'+read('orbital-sky.css'));
      if (epoch !== state.epoch || !permitted(wc)) { await wc.removeInsertedCSS(key).catch(()=>{}); return; }
      state.key = key;
      await run(wc, 'window.__orbitalBrandPath='+JSON.stringify(brandPath)+';\n'+
        ['page-bridge.js','orbital-sky.js','theme.js','dashboard.js'].map(read).join('\n;\n'));
      if (epoch === state.epoch) state.applied = true;
    } catch (err) {
      status({stage:'theme-load',error:String(err.message).slice(0,190)});
    } finally {state.pending=false;}
  }
  function observe(wc) {
    const state={epoch:0,pending:false,applied:false,key:null};
    states.set(wc,state);
    const navigate=()=>{state.epoch++;state.applied=false;state.key=null;};
    wc.on('did-start-navigation',(_e,details,inPlace,main)=>{
      if (typeof details==='object' ? details.isMainFrame && !details.isSameDocument : main && !inPlace) navigate();
    });
    wc.on('dom-ready',()=>apply(wc,state));
    wc.on('destroyed',()=>states.delete(wc));
    wc.on('console-message',async (_event, ...args)=>{
      const message=typeof args[0] === 'object' ? args[0]?.message : args[1];
      const m=/^orbital:read:(\d{1,9})$/.exec(message||'');
      if (!m || !permitted(wc) || !enabled()) return;
      const id=Number(m[1]), epoch=state.epoch;
      try {
        const query=await run(wc,'window.__orbitalTake?.('+id+')');
        if (!query || ![7,30,90].includes(Number(query.days)) || String(query.workspace||'').length>1024) return;
        const result=await readStats({days:Number(query.days),workspace:query.workspace});
        if (epoch===state.epoch && permitted(wc))
          await run(wc,'window.__orbitalAnswer?.('+id+','+JSON.stringify(result)+',null)');
      } catch {
        if (epoch===state.epoch && permitted(wc))
          await run(wc,'window.__orbitalAnswer?.('+id+',null,"本机用量暂时无法读取")').catch(()=>{});
      }
    });
    return state;
  }
  let busy=false;
  async function tick() {
    if(busy) return;
    busy=true;
    try {
      const wins=active();
      for(const wc of wins) {
        if(!permitted(wc)) continue;
        const state=states.get(wc)||observe(wc);
        if (!enabled()) {
          if(state.applied) {
            if(state.key) await wc.removeInsertedCSS(state.key).catch(()=>{});
            state.applied=false;state.key=null;
            wc.reload();
          }
          continue;
        }
        await apply(wc,state);
        if(state.applied && permitted(wc)) {
          const current=await run(wc,inspection);
          if(fs.existsSync(path.join(path.dirname(diagnostic),'check-model.flag')))
            current.modelTrace=await run(wc,'Array.isArray(window.__orbitalModelTrace)?window.__orbitalModelTrace.slice(-32):[]');
          status({stage:'ready',...current});
        }
      }
    } catch (err) {status({stage:'checking',error:String(err.message).slice(0,180)});}
    finally {busy=false;}
  }
  electron.app.whenReady().then(()=>{
    status({stage:'waiting-for-window'});
    tick();
    electron.app.on('browser-window-created',()=>setTimeout(tick,150));
    electron.app.on('web-contents-created',(_event,wc)=>wc.once('dom-ready',()=>setTimeout(tick,0)));
    const interval=setInterval(tick,3000);
    interval.unref?.();
  });
}
module.exports = {start};
