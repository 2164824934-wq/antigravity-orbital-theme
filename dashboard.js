(() => {
  'use strict';
  const styles = `
    :host{display:block;box-sizing:border-box;width:min(100%,650px);max-width:100%;min-width:0;color:#f0eef8;font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;color-scheme:dark}
    *,*::before,*::after{box-sizing:border-box} button,select{font:inherit;color:inherit} button{cursor:pointer}
    .shell{background:linear-gradient(145deg,rgba(27,29,40,.90),rgba(23,23,34,.88));border:1px solid #8f88ad38;border-radius:17px;padding:clamp(12px,2vw,22px);box-shadow:inset 0 1px 1px #ece5ff09,0 8px 26px #0003;backdrop-filter:blur(14px)}
    .tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px;padding:3px;border:1px solid #827c9d19;background:#0a0b143a;border-radius:50px}
    .tabs button,.days button,.refresh,.native{border:1px solid transparent;background:transparent;border-radius:20px}
    .tabs button{font-weight:600;padding:9px 2px;color:#cdcadb;white-space:nowrap}.tabs button[aria-selected=true]{background:linear-gradient(160deg,#454253aa,#302d42);border-color:#89829948;color:#fff;box-shadow:0 1px 5px #0003}.icon{display:inline-block;margin-right:6px;color:#b9a6ef;font-weight:normal}
    :focus-visible{outline:2px solid #d0baff;outline-offset:2px}.body{padding-top:14px}.filters,.top,.legend,.labels{display:flex;align-items:center;gap:7px}.filters{flex-wrap:wrap;margin-bottom:10px}.days{display:flex;gap:3px}.days button,.refresh,.native{color:#dcd8eb;background:#28273180;border-color:#9690ae28;border-radius:6px;padding:3px 7px;font-size:12px}.days button[aria-pressed=true]{background:#57506780;border-color:#d7c4ff55;color:white}.refresh{margin-left:auto;white-space:nowrap}.native{margin-top:7px}
    select{width:100%;margin:0 0 9px;background:#252430d9;border:1px solid #827c9d45;border-radius:6px;padding:5px 8px}.row-filter{display:flex;align-items:center;gap:8px;margin-bottom:7px}.row-filter select{margin:0}.metrics,.quota-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
    .tile,.activity,.quota-card,.model{background:linear-gradient(125deg,#ffffff06,#ffffff02);border:1px solid #91899e24;border-radius:9px}
    .tile{min-width:0;padding:7px 9px}.label{font-size:11px;color:#b3b0bd}.value{font-size:16px;font-weight:600;overflow-wrap:anywhere}.word{font-size:12px;line-height:1.25;margin:3px 0}.accent{color:#c7b5f6}.meter{height:4px;border-radius:20px;background:#84809331;overflow:hidden}.meter span{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,#8f82cc,#c6acf6)}.tile .meter{margin-top:4px}
    .activity{padding:9px;margin-top:7px}.top{justify-content:space-between}.top strong{font-size:13px}.subtle{font-size:11px;color:#b6b1c2}.heat{display:grid;grid-template-columns:repeat(30,minmax(0,1fr));gap:3px;margin-top:8px}.cell{border:1px solid #b1a8c318;border-radius:3px;background:#262630}.heat .cell{aspect-ratio:1}.heat[data-days="7"]{grid-template-columns:repeat(7,minmax(0,1fr));gap:clamp(4px,1.4cqw,9px)}.heat[data-days="7"] .cell{aspect-ratio:1.62;border-radius:6px}.lvl1{background:#514663}.lvl2{background:#7866a1}.lvl3{background:#9980c6}.lvl4{background:linear-gradient(135deg,#ccb6fa,#9973e4);box-shadow:0 0 6px #bb92ff3b}.legend{font-size:10px;color:#aaa5b9;justify-content:flex-end;margin-top:4px;gap:3px}.legend i{width:6px;height:6px;border-radius:2px}
    .quota-grid{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:10px}.quota-card{padding:10px 12px;min-height:69px}.quota-name,.model-name{font-size:13px;font-weight:600}.labels{justify-content:space-between;font-size:11px;color:#bcb8ca;margin:6px 0 3px}.labels b{color:#e7e3ed;font-weight:550}.pname{white-space:nowrap}.quota-state,.empty{font-size:12px;color:#bdb7cb}.empty{padding:12px 0}.quota-state{margin-top:9px}.model-list{display:grid;gap:5px;margin-top:8px;max-height:218px;overflow:auto}.model{padding:7px 9px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:8px}.model .meter{grid-column:1/-1;margin-top:5px}.model small{font-size:11px;color:#bab4c9}
    .trend{height:65px;display:flex;align-items:flex-end;gap:2px;padding:4px 2px 0;border-bottom:1px solid #8e829b50}.column{flex:1;min-width:0;background:linear-gradient(#c5a9ee,#8774b1);border-radius:2px 2px 0 0}
    .model-list{gap:0}.model{border:0;border-bottom:1px solid #91899e24;border-radius:0;background:transparent;padding:6px 2px}.model-name{font-size:12px}.model small{text-align:right}.model .meter{display:none}
    @container (max-width:430px){.model{grid-template-columns:1fr}.model small{text-align:left}.heat:not([data-days="7"]){grid-template-columns:repeat(15,minmax(0,1fr))}}
    @container (max-width:360px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.tabs button{font-size:12px}.icon{margin-right:2px}.shell{padding:10px}.quota-grid{grid-template-columns:1fr}}
    @media(prefers-reduced-transparency:reduce){.shell{background:#1d1c28;backdrop-filter:none}}
  `;
  const el = (tag, cls, text) => {
    const result = document.createElement(tag);
    if (cls) result.className = cls;
    if (text != null) result.textContent = text;
    return result;
  };
  const format = n => n == null ? '—' : new Intl.NumberFormat('en-US', {notation: 'compact', maximumFractionDigits: 1}).format(n);
  const percent = x => x == null ? '—' : Math.round(x * 100) + '%';
  function meter(value) {
    const bar = el('div', 'meter'), fill = el('span');
    if (Number.isFinite(value)) fill.style.width = Math.max(0, Math.min(100, value * 100)) + '%';
    else fill.style.width = '0%';
    bar.setAttribute('aria-hidden','true'); bar.append(fill); return bar;
  }
  function button(text, cls, onClick) {
    const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b;
  }
  const states = new WeakMap();
  function mount(target) {
    if (!target) return;
    if (states.has(target)) return states.get(target);
    const view = target.shadowRoot || target.attachShadow({mode:'open'});
    const sheet = el('style'); sheet.textContent = styles;
    const shell = el('div','shell'), tabs = el('div','tabs'), body = el('div','body');
    shell.style.containerType = 'inline-size'; tabs.setAttribute('role', 'tablist');
    shell.append(tabs,body); view.replaceChildren(sheet,shell);
    let initialTab = 'quota';
    try {
      const saved = localStorage.getItem('orbital.startup.dashboard.tab');
      if (['overview','models','quota'].includes(saved)) initialTab = saved;
    } catch { /* Storage is optional. */ }
    const state = {days: 7, workspace: 'all', tab: initialTab, data:null, quota:null, loading:false, serial:0};
    let quotaTimer=0, quotaRetries=0, quotaSeq=0, quotaLoading=false, quotaSignature='';
    const allTabs = [['overview','▦','概览'],['models','◇','模型'],['quota','▱','模型配额']];
    const tabButton = new Map();
    for (const [key, icon, label] of allTabs) {
      const b = button('', '', () => {
        state.tab=key;
        try { localStorage.setItem('orbital.startup.dashboard.tab', key); } catch {}
        render();
        if (key === 'quota') loadQuota(false);
      });
      b.setAttribute('role','tab'); b.append(el('span','icon',icon), document.createTextNode(label));
      tabButton.set(key,b); tabs.append(b);
    }
    function bridge() { return window.orbitalStats || {}; }
    function refreshButton(fn, label='刷新统计', busy=state.loading) {
      const b = button(busy ? '刷新中…' : '⟳ '+label, 'refresh', fn); b.disabled = busy;
      return b;
    }
    function tile(label,value,hint,cls) {
      const box = el('div','tile'); box.title=hint;
      box.append(el('div','label',label),el('div','value '+(cls||''),value)); return box;
    }
    function filters() {
      const line = el('div','filters'), ds = el('div','days');
      for (const day of [7,30,90]) {
        const b=button('近 '+day+' 天','',()=>{state.days=day; reload();});
        b.setAttribute('aria-pressed',String(state.days===day)); ds.append(b);
      }
      line.append(ds); const row = el('div','row-filter'), sel = el('select');
      sel.setAttribute('aria-label','工作区');
      for (const w of [{id:'all',label:'全部工作区'},...(state.data?.workspaces||[])]) {
        const opt = el('option','',w.label); opt.value=w.id; sel.append(opt);
      }
      sel.value = state.workspace;
      sel.addEventListener('change',()=>{state.workspace=sel.value;reload();});
      row.append(sel,refreshButton(reload)); body.append(line,row);
    }
    function overview() {
      const d = state.data || {}, grid = el('div','metrics');
      const ratio = d.mainRatio, split = ratio == null ? '—' : percent(ratio)+' / '+percent(1-ratio);
      const part = tile('主会话 / 子代理',split,'已识别父子关系的模型调用，按 Token 用量计算。');
      part.append(meter(ratio));
      grid.append(tile('会话数',format(d.conversations),'区间内有模型调用或更新的本机会话。'),
        tile('消息数',(d.messagesPartial && d.messages!=null ? '≥ ' : '')+format(d.messages),'本机索引中可归入本时段的用户和助手消息。≥ 表示部分历史缺少索引或日期。'),
        tile('Token 总量',format(d.tokens),d.tokens==null?'尚无可用记录':d.tokens.toLocaleString()+' tokens','accent'),
        tile('缓存命中率',percent(d.cacheRatio),'已缓存输入 Token ÷（已缓存输入 + 新输入 Token）。','accent'),
        tile('最常用模型',d.mostUsedModel||'—','按记录的模型调用次数排序。','word'),part);
      body.append(grid);
      const daily=d.daily||[], active=daily.filter(r=>r.tokens>0).length;
      const wrap=el('div','activity'), top=el('div','top'), heat=el('div','heat');
      top.append(el('strong','','每日活跃度'),el('span','subtle',d.available?'活跃 '+active+' / '+state.days+' 天':'暂无用量记录'));
      heat.dataset.days=String(state.days);
      const peak=Math.max(1,...daily.map(r=>r.tokens||0));
      for (const r of daily) {
        const level=!r.tokens?0:Math.max(1,Math.ceil(4*Math.sqrt(r.tokens/peak)));
        const cell=el('div','cell lvl'+level);
        cell.title=r.date+' · '+(r.tokens==null?'暂无记录':r.tokens.toLocaleString()+' tokens'); heat.append(cell);
      }
      const legend=el('div','legend'); legend.append('少');
      for(let i=0;i<5;i++){const swatch=el('i','cell lvl'+i);legend.append(swatch);}
      legend.append('多'); wrap.append(top,heat,legend); body.append(wrap);
    }
    function models() {
      const entries=state.data?.models||[];
      if (!entries.length) { body.append(el('div','empty','此时段暂无模型用量记录')); return; }
      const daily=state.data?.daily||[], peak=Math.max(1,...daily.map(d=>d.tokens||0));
      const chart=el('div','trend'); chart.setAttribute('aria-label','每日 Token 用量');
      for (const day of daily) {
        const bar=el('div','column');bar.style.height=day.tokens?Math.max(2,day.tokens/peak*100)+'%':'0';
        bar.title=day.date+' · '+(day.tokens??0).toLocaleString()+' tokens';chart.append(bar);
      }
      body.append(chart);
      const list=el('div','model-list'), sum=entries.reduce((n,r)=>n+r.tokens,0);
      for (const r of entries) {
        const row=el('div','model');
        row.title=r.tokens.toLocaleString()+' tokens · '+r.calls+' 次模型调用';
        const details = r.inputTokens==null ? format(r.tokens)+' tokens · '+r.calls+' 次' :
          r.inputTokens.toLocaleString()+' 输入 / '+r.outputTokens.toLocaleString()+' 输出 · 缓存 '+percent(r.cacheKnown && r.inputTokens ? r.cacheTokens/r.inputTokens : null)+' · '+percent(sum ? r.tokens/sum : null);
        row.append(el('span','model-name',r.name),el('small','',details));
        list.append(row);
      }
      body.append(list);
    }
    function quota() {
      const top=el('div','top');top.append(el('strong','','剩余模型配额'),refreshButton(()=>loadQuota(true),'刷新配额',quotaLoading));body.append(top);
      const groups=Array.isArray(state.quota?.groups)?state.quota.groups:[];
      const cards=el('div','quota-grid');
      if (!groups.length) body.append(el('div','quota-state','尚未取得原生配额'));
      for (const g of groups) {
        const card=el('div','quota-card');card.append(el('div','quota-name',g.name));
        if (!g.periods?.length) card.append(el('div','quota-state','尚未取得原生配额'));
        for (const p of g.periods || []) {
          const row=el('div','labels'), n=p.remainingPercent;
          let reset=String(p.resetText || p.resetLabel || '').replace(/^[\s·•・|｜]+/u,'').trim();
          if (/^(?:(?:当前)?(?:额度)?重置(?:时间)?|reset(?: time)?)?\s*[:：]?\s*(?:未知|暂无|不详|unknown|n\/a|[—–-]+)$/i.test(reset)) reset='';
          if (!reset && p.resetAt && Number.isFinite(Date.parse(p.resetAt))) reset=new Date(p.resetAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
          const time=reset?' · '+reset:'';
          row.append(el('span','pname',p.label),el('b','', (Number.isFinite(n)?Math.round(n)+'%':'—')+time));card.append(row,meter(Number.isFinite(n)?n/100:null));
        }
        cards.append(card);
      }
      if (groups.length) body.append(cards);
      if (typeof bridge().openUsage === 'function') body.append(button('查看原生用量','native',()=>bridge().openUsage()));
    }
    function render() {
      for(const [id,b] of tabButton)b.setAttribute('aria-selected',String(id===state.tab));
      body.replaceChildren();
      if(state.tab==='quota')quota();else {filters();if(state.tab==='overview')overview();else models();}
    }
    async function loadQuota(force) {
      const s=bridge(), seq=++quotaSeq;
      clearTimeout(quotaTimer);
      if(force){quotaRetries=0;quotaLoading=true;if(state.tab==='quota')render();}
      let changed=false;
      try {
        const value = typeof s.readQuota==='function' ? await s.readQuota({refresh:force}) : window.orbitalQuotaSnapshot;
        if(seq===quotaSeq && value){
          const signature=JSON.stringify(value.groups || []);
          changed=signature!==quotaSignature;
          state.quota=value;quotaSignature=signature;
        }
      } catch { /* No verified snapshot is available yet. */ }
      if(seq!==quotaSeq)return;
      const wasLoading=quotaLoading;quotaLoading=false;
      if(target.isConnected && state.tab==='quota'){
        if(changed || wasLoading)render();
        const delay=[650,1400,2800][quotaRetries] || 5000;
        quotaRetries=Math.min(3,quotaRetries+1);
        quotaTimer=setTimeout(()=>{if(target.isConnected && state.tab==='quota')loadQuota(false);},delay);
      }
    }
    async function reload() {
      const seq=++state.serial;
      state.loading=true; render();
      const s=bridge();
      try {
        const result = s.readStats ? await s.readStats({days:state.days,workspace:state.workspace}) :
          (window.orbitalReadStats ? await window.orbitalReadStats({days:state.days,workspace:state.workspace}) : null);
        if(seq===state.serial)state.data=result;
      } catch { if(seq===state.serial)state.data=null; }
      finally { if(seq===state.serial){state.loading=false;if(target.isConnected)render();} }
    }
    const api={refresh:reload, refreshQuota:()=>loadQuota(false)};
    states.set(target,api); reload(); if (state.tab==='quota') loadQuota(false); return api;
  }
  window.OrbitalDashboard = {mount, refresh() {
    const node=document.getElementById('orbital-dashboard'); if (node) { const instance=mount(node); instance.refresh(); instance.refreshQuota(); }
  }};
  document.addEventListener('orbital:dashboard-ready', event => mount(event.detail?.root));
  mount(document.getElementById('orbital-dashboard'));
})();
