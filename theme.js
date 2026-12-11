(() => {
  'use strict';
  if (window.__orbitalThemeInstalled) return;
  window.__orbitalThemeInstalled = true;

  const byId = id => '[data-testid="' + id + '"]';
  const composerSelector = '.surface-composer,' + byId('agent-input-box') + ',' + byId('composer');
  const conversationSelector = byId('conversation-view');
  const triggerSelector = byId('model-selector-trigger');
  const homeSelector = byId('home-greeting') + ',' + byId('conversation-welcome');
  const modelsSelector = byId('model-selector-panel') + ',' + byId('model-selector-list');
  const nativeRow = 'button,[role="option"],[role^="menuitem"],[role="radio"],[role="button"],' + byId('model-selector-item');
  const optionSelector = byId('model-selector-effort-option') + ',[data-effort],' + nativeRow;
  const visible = node => !!node && node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility !== 'hidden';
  const chosen = node => node.matches('[aria-selected="true"],[aria-checked="true"],[aria-pressed="true"],[data-selected="true"],[data-state="checked"]');
  const normalized = value => (value || '').replace(/\s+/g, ' ').trim();
  const label = node => normalized(node.getAttribute('aria-label') || node.textContent);
  let mount = null;
  let homeLayout = null;
  let pending = false;
  let lastMenuTrigger = null;
  let sliderOwner = null;
  let readout = null;
  let metricTimer = 0;

  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; sync(); }, 70);
  }

  function findHome(composer) {
    // The native greeting is visually replaced by our masthead. A connected,
    // visible masthead therefore keeps its original anchor eligible.
    const existing = mount?.isConnected && visible(mount) && mount.__host?.isConnected ? mount.__host : null;
    const explicit = [...document.querySelectorAll(homeSelector)].find(node => visible(node) || node === existing);
    if (explicit) return explicit;
    if (!composer || composer.closest(conversationSelector)) return null;
    if (existing) return existing;
    // Earlier builds place the native title above the prompt without a test ID.
    for (let node = composer.parentElement; node && node !== document.body; node = node.parentElement) {
      const headings = [...node.querySelectorAll('h1,h2')];
      const heading = headings.find(h => visible(h) && /^(?:Antigravity|Google Antigravity|Welcome to Antigravity|欢迎使用\s*Antigravity)$/i.test(normalized(h.textContent)));
      if (heading && !heading.closest('aside,nav,[role="dialog"],[data-markdown-root]')) return heading;
    }
    return null;
  }

  function makeBrand() {
    const brand = document.createElement('div');
    brand.className = 'orbital-brand';
    const svgNode = (name, attrs) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg',name);
      for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
      return node;
    };
    const svg = svgNode('svg',{viewBox:'0 0 108 62',width:84,height:48,'aria-hidden':'true'});
    const defs = svgNode('defs',{});
    const fill = svgNode('linearGradient',{id:'orbital-brand-color',x2:'.3',y2:'1'});
    fill.append(svgNode('stop',{'stop-color':'#f7eaff'}),svgNode('stop',{offset:1,'stop-color':'#9e85d2'}));
    defs.append(fill);
    svg.append(defs,svgNode('ellipse',{cx:53,cy:31,rx:47,ry:10,transform:'rotate(-19 53 31)',fill:'none',stroke:'#c8b6ed','stroke-opacity':'.76','stroke-width':'.65'}),
      svgNode('path',{d:window.__orbitalBrandPath || 'M30 146Q48 121 61 80Q76 30 90 30Q105 30 120 80Q133 121 150 146Q153 154 145 150Q129 141 117 124Q103 103 90 101Q76 102 63 121Q48 143 35 150Q27 153 30 146Z',transform:'translate(25 2) scale(.32)',fill:'url(#orbital-brand-color)'}));
    const title = document.createElement('span');
    title.textContent='Antigravity';
    brand.append(svg,title);
    return brand;
  }

  function attachHome(anchor) {
    if (!anchor) {
      homeLayout?.disconnect();homeLayout=null;
      if (mount) mount.remove();
      mount = null;
      return;
    }
    if (mount?.isConnected && mount.__host === anchor) return;
    homeLayout?.disconnect();homeLayout=null;
    if (mount) mount.remove();
    mount = document.createElement('section');
    mount.className = 'orbital-home-hub';
    mount.__host = anchor;
    mount.setAttribute('aria-label', 'Antigravity');
    const root = document.createElement('div');
    root.id = 'orbital-dashboard';
    mount.append(makeBrand(), root);
    const heading = anchor.matches('h1,h2') ? anchor : anchor.querySelector('h1,h2');
    if (heading) heading.dataset.orbitalNativeHeading = '';
    if (anchor.matches('h1,h2') || !anchor.querySelector(composerSelector)) {
      anchor.dataset.orbitalGreeting = '';
      anchor.after(mount);
    } else {
      if (heading) heading.after(mount);
      else anchor.prepend(mount);
    }
    document.dispatchEvent(new CustomEvent('orbital:dashboard-ready', {detail:{root}}));
    const hub=mount, home=hub.closest('.agy-home');
    if(home){
      // The client bottom-aligns its welcome area. Place the artwork and dashboard
      // within the open sky while the native composer keeps its available space.
      let offset=0;
      const align=()=>{
        if(!hub.isConnected)return;
        const area=home.getBoundingClientRect(),box=hub.getBoundingClientRect(),card=root.getBoundingClientRect();
        document.documentElement.style.setProperty('--orbital-home-edge',Math.round(area.left)+'px');
        const natural=box.top-offset;
        const desired=Math.max(area.top+4,innerHeight*.25-(card.top-box.top));
        offset=area.height>=560 && area.width>=440 ? Math.min(0,Math.round(desired-natural)):0;
        hub.style.translate='0 '+offset+'px';
      };
      homeLayout=new ResizeObserver(align);
      homeLayout.observe(home);homeLayout.observe(hub);align();
    }
  }

  const levels = [
    {name:'minimal', test:/\bminimal\b|极低|最低/i},
    {name:'low', test:/\blow\b|(?:^|[\s（(])低(?:[\s）)]|$)/i},
    {name:'medium', test:/\bmedium\b|\bmed\b|(?:^|[\s（(])中(?:等)?(?:[\s）)]|$)/i},
    {name:'extra high', test:/\b(?:extra[\s_-]*high|x[\s_-]*high)\b|超高|极高/i},
    {name:'high', test:/\bhigh\b|(?:^|[\s（(])高(?:[\s）)]|$)/i},
    {name:'max', test:/\bmax(?:imum)?\b|最高/i},
  ];
  const rank = ['minimal','low','medium','high','extra high','max'];
  function effort(value) { return levels.find(e => e.test.test(value || ''))?.name || ''; }
  function modelName(value) {
    let result = normalized(value).replace(/^(?:select model|choose model|model|选择模型|模型)\s*[:：]?\s*/i, '');
    for (const level of levels) result = result.replace(level.test, ' ');
    return normalized(result.replace(/\bnew\b|新模型|[()（）✓✔]/giu, '')).toLowerCase();
  }

  function getPanel() {
    const open = node => visible(node) && !node.closest('[aria-hidden="true"],[inert],[data-state="closed"],[data-ending-style],[data-closed]') &&
      getComputedStyle(node).opacity!=='0';
    const identified = [...document.querySelectorAll(modelsSelector)].filter(open);
    const native = identified.find(node => node.matches(byId('model-selector-panel'))) || identified[0];
    if (native) return native;
    if (!lastMenuTrigger?.isConnected || lastMenuTrigger.getAttribute('aria-expanded') !== 'true') return null;
    const controlled = document.getElementById(lastMenuTrigger.getAttribute('aria-controls'));
    return open(controlled) ? controlled : null;
  }

  const groupSelector = byId('model-selector-effort-group');
  const modelItemSelector = [groupSelector, byId('model-selector-item'), byId('model-selector-orchestrator')].join(',');
  const modelBrands = [
    ['gemini', /^(?:google[\s/:_-]+)?gemini\b/i],
    ['claude', /^(?:anthropic[\s/:_-]+)?claude\b/i],
    ['openai', /^(?:openai[\s/:_-]+)?(?:gpt|chatgpt|codex|o[1-9]\d*)(?=$|[\s._:/-]|\d)/i]
  ];
  let iconPanel = null;
  const nativeModelIcon = byId('model-selector-icon');
  function decorateModelRows(panel) {
    const labels = new Map();
    const brokenIcons = new Set();
    for (const row of panel.querySelectorAll(modelItemSelector)) {
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      let text;
      while ((text = walker.nextNode())) {
        if (text.data.trim() && !text.parentElement.closest('svg,[aria-hidden="true"]')) break;
      }
      if (!text) continue;
      const name = normalized(row.getAttribute('data-model-base') || text.data);
      const brand = row.matches(byId('model-selector-orchestrator')) || /^orchestrator\b/i.test(name)
        ? 'orchestrator' : modelBrands.find(([, pattern]) => pattern.test(name))?.[0];
      if (!brand) continue;
      // 2.39 puts a native brand image next to the label; 2.36 has no image slot.
      const item = row.closest('[role^="menuitem"],[role="option"]') || row;
      const icon = item.querySelector(nativeModelIcon);
      if (icon) {
        if (!(icon instanceof HTMLImageElement) || !icon.complete || icon.naturalWidth) continue;
        brokenIcons.add(icon);
      }
      labels.set(text.parentElement, brand);
    }
    for (const icon of panel.querySelectorAll('[data-orbital-broken-icon]')) {
      if (!brokenIcons.has(icon)) icon.removeAttribute('data-orbital-broken-icon');
    }
    for (const icon of brokenIcons) icon.toggleAttribute('data-orbital-broken-icon', true);
    for (const old of panel.querySelectorAll('[data-orbital-model-icon]')) {
      if (!labels.has(old)) old.removeAttribute('data-orbital-model-icon');
    }
    for (const [label, brand] of labels) {
      if (label.dataset.orbitalModelIcon !== brand) label.dataset.orbitalModelIcon = brand;
    }
  }
  const iconObserver = new MutationObserver(() => { if (iconPanel) decorateModelRows(iconPanel); });
  for (const event of ['load','error']) document.addEventListener(event, e => {
    if (e.target.matches?.(nativeModelIcon) && iconPanel?.contains(e.target)) decorateModelRows(iconPanel);
  }, true);
  function watchModelIcons(panel) {
    if (panel === iconPanel) return;
    iconObserver.disconnect();
    iconPanel = panel;
    if (!panel) return;
    decorateModelRows(panel);
    iconObserver.observe(panel, {subtree:true, childList:true, characterData:true, attributes:true,
      attributeFilter:['data-model-base','data-testid','src']});
  }
  const groupRows = groupSelector + ',' + byId('model-selector-item') + ',[role="menuitem"]';
  const delay = ms => new Promise(resolve => setTimeout(resolve,ms));
  let menuState = null;
  let selection = null;
  let menuLease = null;
  const pickerLevels = new WeakMap();
  const trace = window.__orbitalModelTrace = [];
  function modelTrace(event, model, detail='') {
    trace.push([Math.round(performance.now()),event,String(model||'').slice(0,72),String(detail).slice(0,160)]);
    if(trace.length>48)trace.shift();
  }

  function activeModel(trigger) {
    const text = normalized(trigger?.getAttribute('data-model-label') || trigger?.textContent).split(/\s+·\s+/)[0];
    return modelName(text) || modelName(trigger ? label(trigger) : '');
  }
  function activeLevel(trigger) {
    return effort(trigger.getAttribute('data-model-label')?.split(/\s+·\s+/)[0]) || effort(normalized(trigger.textContent)) || effort(label(trigger)) ||
      effort(trigger.querySelector('[data-effort]')?.getAttribute('data-effort'));
  }
  function rowMatches(row, key) {
    if (!row || !key) return false;
    const exact = row.getAttribute('data-model-base') || row.querySelector('[data-model-base]')?.getAttribute('data-model-base');
    if (exact) return modelName(exact) === key;
    const name = normalized(row.textContent).toLowerCase();
    if (!name.startsWith(key)) return false;
    return /^(?:\s|[✓✔ⓘ()（）·]|new|新|low|medium|high|extra|xhigh|minimal|max|低|中|等|高|极|超)*$/i.test(name.slice(key.length));
  }
  function matchingRow(panel,key) {
    const row = [...panel.querySelectorAll(groupRows)].find(node=>visible(node) && rowMatches(node,key));
    return row?.querySelector(groupSelector) || row;
  }
  function nativeOptions(state) {
    const {panel,trigger,key} = state;
    if (!panel.isConnected || activeModel(trigger)!==key) return [];
    const anchor=matchingRow(panel,key);
    if (state.foreignHover && anchor) return [];
    const groupOwner = anchor?.closest('[aria-controls]') || anchor?.querySelector('[aria-controls]');
    const linked = groupOwner && document.getElementById(groupOwner.getAttribute('aria-controls'));
    const scope = [panel];
    if (visible(linked) && !panel.contains(linked)) scope.push(linked);
    const picked = new Map();
    for (const root of scope) for (const node of root.querySelectorAll(optionSelector)) {
      if (!visible(node) || node.closest('.orbital-effort')) continue;
      const control=node.matches(nativeRow) ? node : node.closest(nativeRow) || node;
      if (control.matches(':disabled,[aria-disabled="true"],[data-disabled=""],[data-disabled="true"]') ||
          control.hasAttribute('aria-haspopup') && control.getAttribute('aria-haspopup')!=='false') continue;
      const content=normalized(node.textContent);
      const text=effort(content) ? content : label(node);
      const code=node.getAttribute('data-effort') || control.getAttribute('data-effort');
      const level=effort(code || text);
      if (!level || picked.has(level)) continue;
      const base=node.closest('[data-model-base]')?.getAttribute('data-model-base');
      if (base && modelName(base)!==key) continue;
      const words=modelName(text);
      const specificallyEffort=node.matches(byId('model-selector-effort-option')+', [role="radio"], [role="menuitemradio"], [data-effort]');
      if (words && words!==key && !(specificallyEffort && code && base)) continue;
      if (anchor && !specificallyEffort && words) continue;
      picked.set(level,{level,control,selected:chosen(control)||chosen(node)||control.hasAttribute('data-checked')||
        !!control.querySelector(byId('menu-item-check'))});
    }
    return [...picked.values()].sort((a,b)=>rank.indexOf(a.level)-rank.indexOf(b.level));
  }
  function simulateHover(row, entering, related) {
    const r=row.getBoundingClientRect(), x=r.left+r.width*.42,y=r.top+r.height*.5;
    const container=row.closest('[role="menuitem"],[data-testid="model-selector-item"]');
    for (const type of entering ? ['pointerover','mouseover','pointerenter','mouseenter','pointermove','mousemove'] :
                                 ['pointerout','mouseout','pointerleave','mouseleave']) {
      const Pointer=type.startsWith('pointer');
      const EventType=Pointer ? PointerEvent : MouseEvent;
      const bubbles=!type.endsWith('enter')&&!type.endsWith('leave');
      const init={bubbles,composed:true,cancelable:true,view:window,relatedTarget:related,
        clientX:x,clientY:y,pointerType:'mouse',pointerId:1};
      row.dispatchEvent(new EventType(type,init));
      if (!bubbles && container && container!==row) container.dispatchEvent(new EventType(type,init));
    }
  }
  function cacheOptions(state, options) {
    if (options.length<2) return false;
    const current=activeLevel(state.trigger) || options.find(o=>o.selected)?.level;
    if (!current || !options.some(o=>o.level===current)) return false;
    state.levels=options.map(o=>o.level);
    state.current=current;
    let remembered=pickerLevels.get(state.trigger);
    if(!remembered)pickerLevels.set(state.trigger,remembered=new Map());
    remembered.set(state.key,{levels:state.levels.slice(),time:performance.now()});
    return true;
  }
  function modelUnchanged(state) {
    return menuState===state && state.panel.isConnected && state.trigger.isConnected && activeModel(state.trigger)===state.key;
  }
  function selectionFor(state) {
    return selection?.key===state.key && (selection.trigger===state.trigger ||
      (!selection.trigger.isConnected && selection.composer===state.trigger.closest(composerSelector))) ? selection : null;
  }
  function confirmSelection(state,options) {
    const action=selectionFor(state);
    if (!action?.sent) return false;
    const checked=options.filter(option=>option.selected);
    if (checked.length===1) action.checked=checked[0].level;
    if (action.checked!==action.level || activeLevel(state.trigger)!==action.level) return false;
    modelTrace('confirmed',state.key,action.level);
    state.current=action.level;
    selection=null;
    schedule();
    return true;
  }
  async function revealOptions(state, commit) {
    const row=matchingRow(state.panel,state.key);
    if (!row || !modelUnchanged(state)) return;
    const request=++state.request;
    state.probing=true;
    state.foreignHover=false;
    state.panel.setAttribute('data-orbital-probing','');
    const rowItem=row.closest('[role="menuitem"]') || row;
    const related=sliderOwner?.querySelector('input') || state.panel;
    const nativeHover=rowItem.matches(':hover');
    modelTrace(commit?'open-for-choice':'read-options',state.key,commit||'');
    try {
      simulateHover(row,true,related);
      for (const timeout of [0,24,42,70,100,120,150]) {
        await delay(timeout);
        if (!modelUnchanged(state) || request!==state.request || state.foreignHover) return;
        const options=nativeOptions(state);
        if (!cacheOptions(state,options)) continue;
        modelTrace('native-options',state.key,options.map(o=>o.level+(o.selected?'*':'')).join(','));
        // Hide just the transient native option container during a synthetic
        // probe. Physical row hover is always left available to the user.
        if (!nativeHover) {
          let common=options[0].control.parentElement;
          while(common && !options.every(o=>common.contains(o.control))) common=common.parentElement;
          if (common && common!==state.panel && !common.querySelector(groupSelector) && state.panel.contains(common)) {
            common.setAttribute('data-orbital-probe-options','');
            state.hiddenFlyout=common;
          }
        }
        if (commit) {
          const target=options.find(o=>o.level===commit);
          if (target && modelUnchanged(state)) commitNative(state,target);
        } else confirmSelection(state,options);
        return;
      }
    } finally {
      if(request===state.request) {
        if (row.isConnected && !nativeHover && !state.foreignHover) simulateHover(row,false,related);
        state.probing=false;
        schedule();
        // The native close animation may outlast the mouseleave event.
        setTimeout(()=>{if (state.request===request) {
          state.panel.removeAttribute('data-orbital-probing');
          state.hiddenFlyout?.removeAttribute('data-orbital-probe-options');
          // On reopening, the pointer may land on another row before layout
          // settles. A cancelled first probe must not suppress the slider.
          if(!commit && !state.levels.length && state.probeCount<3 && modelUnchanged(state)){
            state.probed=false;
            schedule();
          }
        }},130);
      }
    }
  }
  function styleLevel(slider,index) {
    const selected=slider._state.levels[index];
    if (!selected) return;
    slider.style.setProperty('--orbital-progress',(index/(slider._state.levels.length-1)*100)+'%');
    slider.dataset.orbitalPower=index===slider._state.levels.length-1?'max':index>0?'partial':'idle';
    const name=selected.replace(/\b\w/g,c=>c.toUpperCase());
    slider.title='推理强度 · '+name;
    slider.querySelector('input').setAttribute('aria-valuetext',name);
  }
  function makeStarFlow() {
    const stars=document.createElement('span');
    stars.className='orbital-starflow';
    stars.setAttribute('aria-hidden','true');
    // Longer, brighter streaks cross the track faster than the fine distant ones.
    for(let i=0;i<17;i++) {
      const streak=document.createElement('i');
      const depth=((i*7)%17)/16;
      const period=1.09/(.42+1.20*depth);
      streak.style.setProperty('--lane',(11+(i*29)%76)+'%');
      streak.style.setProperty('--flight',period.toFixed(3)+'s');
      streak.style.setProperty('--offset',(-period*((i*11+3)%17)/17).toFixed(3)+'s');
      streak.style.setProperty('--trail',(3.8+depth*14).toFixed(1)+'px');
      streak.style.setProperty('--thickness',(.62+.82*depth).toFixed(2)+'px');
      streak.style.setProperty('--shine',(.39+.57*depth).toFixed(2));
      stars.append(streak);
    }
    return stars;
  }
  function endMenuHandoff(action) {
    if(!action)return;
    action.copy?.remove();
    if(menuLease===action){
      document.documentElement.removeAttribute('data-orbital-switch-cover');
      menuLease=null;
    }
  }
  const pickerShell=panel=>panel.closest('[role="menu"]') || panel;
  function makeMenuCopy(panel,action) {
    watchModelIcons(panel);
    const shell=pickerShell(panel), rect=shell.getBoundingClientRect(), copy=shell.cloneNode(true);
    const originals=[shell,...shell.querySelectorAll('*')], replicas=[copy,...copy.querySelectorAll('*')];
    copy.inert=true;
    copy.setAttribute('aria-hidden','true');
    copy.setAttribute('data-orbital-menu-copy','');
    // The app can fade a still-connected menu before reporting that it closed.
    // Keep the visual copy out of native selector and focus lookups.
    action.scrollOffsets=[];
    for(let i=0;i<originals.length;i++){
      const source=originals[i],node=replicas[i];
      node.removeAttribute('id');node.removeAttribute('data-testid');node.removeAttribute('autofocus');
      if(source.scrollTop || source.scrollLeft)action.scrollOffsets.push([node,source.scrollLeft,source.scrollTop]);
      // The copy is outside the native portal. Preserve its actual paint,
      // including hovered rows, inherited theme colors and the glass frame.
      if(node instanceof HTMLElement){
        const css=getComputedStyle(source);
        for(const prop of ['color','background-color','background-image','border-color','box-shadow'])
          node.style.setProperty(prop,css.getPropertyValue(prop));
      }
    }
    const panelCopy=replicas[originals.indexOf(panel)];
    panelCopy.querySelectorAll('[data-orbital-probe-options],[role="menu"]').forEach(node=>node.remove());
    for(const owner of panel.querySelectorAll('[aria-controls]')){
      const flyout=document.getElementById(owner.getAttribute('aria-controls'));
      if(flyout && panel.contains(flyout) && flyout!==panel)replicas[originals.indexOf(flyout)]?.remove();
    }
    const style=getComputedStyle(shell);
    for(const property of ['display','padding','gap','flex-direction','align-items','font','color','direction']){
      copy.style.setProperty(property,style.getPropertyValue(property));
    }
    Object.assign(copy.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
    if(!copy.querySelector('.orbital-effort') && sliderOwner)copy.prepend(sliderOwner.cloneNode(true));
    const copiedInput=copy.querySelector('.orbital-effort input');
    if(copiedInput)copiedInput.value=action.modelChoice ? (panel.querySelector('.orbital-effort input')?.value || '0') : String(action.levels.indexOf(action.level));
    return copy;
  }

  function reopenNativePicker(trigger) {
    const r=trigger.getBoundingClientRect();
    const init={bubbles:true,composed:true,cancelable:true,view:window,button:0,
      pointerType:'mouse',isPrimary:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2};
    for(const type of ['pointerdown','mousedown','pointerup','mouseup']){
      const Constructor=type.startsWith('pointer')?PointerEvent:MouseEvent;
      trigger.dispatchEvent(new Constructor(type,{...init,buttons:type.endsWith('down')?1:0}));
    }
    // Some client versions open on mousedown, others use the button's click.
    if(trigger.getAttribute('aria-expanded')!=='true' && !getPanel())trigger.click();
  }

  function menuHandoff(state,action) {
    endMenuHandoff(menuLease);
    const panel=state.panel;
    const startBox=pickerShell(panel).getBoundingClientRect(), anchorBox=action.trigger.getBoundingClientRect();
    const horizontal=Math.abs(startBox.left-anchorBox.left)<=Math.abs(startBox.right-anchorBox.right) ? 'left' : 'right';
    const vertical=startBox.bottom<=anchorBox.top+8 ? 'bottom' : 'top';
    const copy=makeMenuCopy(panel,action);
    action.copy=copy;
    menuLease=action;
    let lastAttempt=-Infinity,missingSince=0,attempts=0,stablePanel=null,stableSince=0;
    const started=performance.now();
    function cover(){
      if(!copy || copy.isConnected)return;
      document.body.append(copy);
      for(const [node,left,top] of action.scrollOffsets)node.scrollTo(left,top);
      if(action.modelChoice)document.documentElement.setAttribute('data-orbital-switch-cover','');
      const live=sliderOwner?.querySelectorAll('.orbital-starflow i') || [];
      copy.querySelectorAll('.orbital-starflow i').forEach((streak,i)=>{
        const original=live[i]?.getAnimations()[0],animation=streak.getAnimations()[0];
        if(animation && original?.currentTime!=null)animation.currentTime=original.currentTime;
      });
    }
    function settled(current,needsSlider=true){
      if(needsSlider && (!sliderOwner || !current.contains(sliderOwner)))return false;
      for(let el=needsSlider ? sliderOwner.querySelector('input') : current;el && el!==document.documentElement;el=el.parentElement){
        const css=getComputedStyle(el);
        if(Number(css.opacity)<.999 || css.visibility==='hidden' || el.dataset.state==='closed')return false;
        if(el.getAnimations().some(animation=>animation.playState==='running' &&
            animation.effect?.getKeyframes().some(frame=>'opacity' in frame || 'transform' in frame || 'scale' in frame)))return false;
      }
      return true;
    }
    // Mount synchronously, before sending even pointerdown to the native option.
    cover();
    let lastBox=null;
    function update() {
      if(menuLease!==action)return;
      const now=performance.now();
      const trigger=action.trigger.isConnected ? action.trigger : action.composer?.querySelector(triggerSelector);
      if(!action.keepOpen || now-started>1600 || !visible(trigger) || trigger.matches(':disabled,[aria-disabled="true"]') ||
          (!action.modelChoice && activeModel(trigger)!==action.key) ||
          trigger.closest(conversationSelector)!==action.view) {endMenuHandoff(action);return;}
      const current=getPanel(), expanded=trigger.getAttribute('aria-expanded');
      if(current && expanded!=='false'){
        if(action.modelChoice){
          if(current!==panel || attempts){
            const key=activeModel(trigger);
            if(menuState?.panel!==current || menuState.key!==key)syncSlider(current,trigger);
            const box=pickerShell(current).getBoundingClientRect();
            if((action.destination && action.destination!==key) || !settled(current,action.needsSlider) ||
                box.width<1 || box.height<1){stablePanel=null;return;}
            if(stablePanel!==current || !lastBox || ['left','top','width','height'].some(p=>Math.abs(lastBox[p]-box[p])>1)){
              stablePanel=current;stableSince=now;lastBox=box;
            }
            const anchor=trigger.getBoundingClientRect();
            const aligned=Math.abs(box[horizontal]-startBox[horizontal]-anchor[horizontal]+anchorBox[horizontal])<=2 &&
              Math.abs(box[vertical]-startBox[vertical]-anchor.top+anchorBox.top)<=2;
            // A temporary position may last several frames between native
            // collision/layout passes. Prefer the previous anchor; allow a
            // genuine side change once the new placement has stopped moving.
            if(now-stableSince>=(aligned ? 65 : 220))endMenuHandoff(action);
          }
          return;
        }
        if(menuState?.panel!==current || !current.contains(sliderOwner))syncSlider(current,trigger);
        const ready=current!==panel || (now-started>=300 && activeLevel(trigger)===action.level);
        if(ready && settled(current)){
          if(stablePanel!==current){stablePanel=current;stableSince=now;}
          if(now-stableSince>=(current===panel?85:50))copy.remove();
        }else{
          stablePanel=null;
          cover();
        }
        missingSince=0;
        return;
      }
      if(!missingSince)missingSince=now;
      stablePanel=null;
      if(now-missingSince>700){endMenuHandoff(action);return;}
      cover();
      if(now-lastAttempt<115 || (expanded==='true' && now-missingSince<130))return;
      lastAttempt=now;
      attempts++;
      modelTrace('open-attempt',activeModel(trigger),'aria='+expanded);
      reopenNativePicker(trigger);
    }
    action.update=update;
    if(action.modelChoice)queueMicrotask(update);
    function paint() {if(menuLease===action){update();requestAnimationFrame(paint);}}
    requestAnimationFrame(paint);
  }
  function retainPickerOnChoice(event) {
    if(!event.isTrusted || (event.type==='keydown' && !['Enter',' '].includes(event.key)))return;
    const panel=getPanel();
    if(!panel)return;
    const row=event.target.closest?.(nativeRow+', '+groupSelector+', '+byId('model-selector-effort-option'));
    if(!row || row.closest('.orbital-effort,:disabled,[aria-disabled="true"],[data-disabled=""],[data-disabled="true"],[role="menuitemcheckbox"]'))return;
    const choices=[groupSelector,byId('model-selector-item'),byId('model-selector-effort-option'),byId('model-selector-orchestrator')].join(',');
    if(!row.matches(choices) && !row.querySelector(choices))return;
    const group=row.closest(groupSelector) || row.querySelector(groupSelector);
    let owner=null, flyout=null;
    for(const anchor of panel.querySelectorAll(groupSelector)){
      const link=anchor.closest('[aria-controls]') || anchor.querySelector('[aria-controls]');
      const content=link && document.getElementById(link.getAttribute('aria-controls'));
      if(visible(content) && (content.contains(row) || anchor===group)){
        owner=anchor;flyout=content;break;
      }
    }
    if(!panel.contains(row) && !flyout?.contains(row))return;
    // Collect only real options belonging to this choice. The old menu may
    // vanish synchronously; the new menu can use these while its flyout mounts.
    const key=modelName((group || owner)?.getAttribute('data-model-base') || row.closest('[data-model-base]')?.getAttribute('data-model-base'));
    const supported=new Set();
    for(const opt of (flyout || panel).querySelectorAll(byId('model-selector-effort-option'))){
      const base=opt.closest('[data-model-base]')?.getAttribute('data-model-base');
      if(!visible(opt) || (base ? modelName(base)!==key : !flyout) ||
          opt.closest(':disabled,[aria-disabled="true"],[data-disabled=""],[data-disabled="true"]'))continue;
      const level=effort(opt.getAttribute('data-effort') || label(opt));
      if(level)supported.add(level);
    }
    const discovered=key && supported.size>1 ? {key,levels:rank.filter(level=>supported.has(level))} : null;
    const trigger=menuState?.panel===panel ? menuState.trigger :
      (lastMenuTrigger?.isConnected ? lastMenuTrigger : document.querySelector(triggerSelector+'[aria-expanded="true"]'));
    if(!visible(trigger))return;
    selection=null;
    menuHandoff({panel},{modelChoice:true,discovered,destination:key,needsSlider:!!(group || owner ||
      row.matches(byId('model-selector-effort-option')) || row.querySelector(byId('model-selector-effort-option'))),keepOpen:true,trigger,
      composer:trigger.closest(composerSelector),view:trigger.closest(conversationSelector)});
  }
  function commitNative(state, target) {
    const action=selectionFor(state), control=target.control;
    if(!action || action.sent || action.level!==target.level || !modelUnchanged(state) ||
        !control.isConnected || !visible(control)) return;
    action.sent=true;
    modelTrace('commit',state.key,target.level+' '+control.tagName+' '+control.getAttribute('role')+' '+control.getAttribute('data-testid'));
    if(action.keepOpen)menuHandoff(state,action);
    // Radix dispatches its cancellable close event after the real radio choice.
    // Native versions that explicitly unmount are handled by the handoff above.
    const stayOpen=event=>{if(action.keepOpen && control.contains(event.target))event.preventDefault();};
    document.addEventListener('menu.itemSelect',stayOpen);
    const rect=control.getBoundingClientRect(), clientX=rect.left+rect.width*.5,clientY=rect.top+rect.height*.5;
    for(const type of ['pointerdown','mousedown','pointerup','mouseup']) {
      if(!control.isConnected) break;
      const Constructor=type.startsWith('pointer') ? PointerEvent : MouseEvent;
      control.dispatchEvent(new Constructor(type,{bubbles:true,composed:true,cancelable:true,view:window,
        button:0,buttons:type.endsWith('down')?1:0,pointerType:'mouse',isPrimary:true,clientX,clientY}));
    }
    if (control.isConnected) control.click();
    document.removeEventListener('menu.itemSelect',stayOpen);
    action.update?.();
    schedule();
  }
  function chooseLevel(slider,input) {
    const state=slider._state, level=state.levels[Number(input.value)];
    if(!level || !modelUnchanged(state)) return;
    styleLevel(slider,Number(input.value));
    if(level===activeLevel(state.trigger)) return;
    state.error='';
    const action={key:state.key,level,trigger:state.trigger,composer:state.trigger.closest(composerSelector),view:state.trigger.closest(conversationSelector),
      levels:state.levels.slice(),sent:false,checked:null,keepOpen:true,start:performance.now(),nextProbe:0};
    selection=action;
    modelTrace('request',state.key,activeLevel(state.trigger)+' > '+level);
    verifyAction(action);
    const row=matchingRow(state.panel,state.key);
    // Freshly re-open the *current* model's real submenu. Never commit a
    // stale node retained from an earlier hover or a different model.
    if(row) { revealOptions(state,level); return; }
    const target=nativeOptions(state).find(o=>o.level===level);
    if(target) commitNative(state,target);
  }
  async function verifyAction(action) {
    // Do not let the old trigger text or old radio selection snap the thumb
    // back while the native client is committing the choice asynchronously.
    for(let n=0;n<30 && selection===action;n++) {
      await delay(110);
      if(selection!==action) return;
      const state=menuState;
      if(!state || !selectionFor(state)) {
        if(action.trigger.isConnected && activeModel(action.trigger)!==action.key) { selection=null;return; }
        continue;
      }
      if(action.sent) {
        const available=nativeOptions(state);
        if(confirmSelection(state,available)) return;
        if(action.keepOpen && !state.probing && activeLevel(state.trigger)===action.level &&
            performance.now()>action.nextProbe && matchingRow(state.panel,state.key)) {
          action.nextProbe=performance.now()+350;
          revealOptions(state,null);
        }
      }
      schedule();
    }
    if(selection===action) {
      modelTrace('timeout',action.key,activeLevel(action.trigger)+' / '+String(action.checked));
      selection=null;
      if(menuState && menuState.key===action.key) {
        menuState.error=activeLevel(menuState.trigger)===action.level ?
          '已读取当前模型档位，原生选中标记尚未确认' : 'Antigravity 尚未确认这次档位切换';
      }
      schedule();
    }
  }
  function removeSlider(){
    if(sliderOwner) sliderOwner.remove();
    sliderOwner=null;
  }
  function syncSlider(panel,trigger) {
    watchModelIcons(panel);
    if(!panel || !trigger) { if(menuLease?.keepOpen)return;menuState=null;removeSlider();return; }
    panel.dataset.orbitalMenu='';
    const key=activeModel(trigger);
    if(!key) { removeSlider();return; }
    if(!menuState || menuState.panel!==panel || menuState.key!==key || menuState.trigger!==trigger) {
      modelTrace('panel',key,activeLevel(trigger)+' / '+panel.getAttribute('data-testid'));
      const reuse=menuLease?.keepOpen && menuLease.key===key && sliderOwner?._state.key===key;
      const discovered=menuLease?.discovered;
      const remembered=menuLease?.modelChoice && pickerLevels.get(trigger)?.get(key);
      const known=discovered?.key===key ? discovered.levels :
        remembered && performance.now()-remembered.time<60000 && remembered.levels.includes(activeLevel(trigger)) &&
        matchingRow(panel,key)?.matches(groupSelector) ? remembered.levels : [];
      menuState={panel,trigger,key,levels:known.slice(),
        current:'',request:0,probed:false,probeCount:0,probing:false,foreignHover:false};
      if(reuse){
        menuState.levels=menuLease.levels.slice();sliderOwner._state=menuState;
        panel.prepend(sliderOwner);
      }else removeSlider();
    }
    const state=menuState, action=selectionFor(state);
    if(action && !state.levels.length) state.levels=action.levels.slice();
    if(!state.probing) {
      const options=nativeOptions(state);
      if(!state.levels.length) cacheOptions(state,options);
      state.current=activeLevel(trigger)||state.current;
      if(!state.levels.length && !state.probed && matchingRow(panel,key)) {
        state.probed=true;state.probeCount++;
        revealOptions(state,null);
      }
    }
    if(state.levels.length<2) return;
    if(!sliderOwner || !panel.contains(sliderOwner)) {
      removeSlider();
      const slider=document.createElement('div'),input=document.createElement('input');
      sliderOwner=slider;
      slider.className='orbital-effort';
      slider._state=state;
      input.type='range';input.min='0';input.step='1';
      input.setAttribute('aria-label','模型推理强度');
      const trackLayer=document.createElement('div');
      trackLayer.className='orbital-track';
      trackLayer.append(input,makeStarFlow());
      slider.append(trackLayer);
      function track(event) {
        const r=input.getBoundingClientRect(), inset=Math.min(r.height/2,r.width/5);
        let fraction=Math.max(0,Math.min(1,(event.clientX-r.left-inset)/Math.max(1,r.width-2*inset)));
        if(getComputedStyle(input).direction==='rtl') fraction=1-fraction;
        input.value=String(Math.round(fraction*(slider._state.levels.length-1)));
        styleLevel(slider,Number(input.value));
      }
      input.addEventListener('pointerdown',e=>{
        if(e.button!==0 || slider._dragging) return;
        e.preventDefault();e.stopPropagation();slider._dragging=true;
        slider.setAttribute('data-orbital-pointer','');
        input.focus({preventScroll:true});
        try{input.setPointerCapture(e.pointerId);}catch{}
        track(e);
        // The compositor can drop capture when the held menu hands off to the
        // native one. Keep tracking this pointer until release or cancellation.
        const drag=new AbortController(), options={capture:true,signal:drag.signal};
        function finish(){
          drag.abort();
          slider._dragging=false;
          if(input.hasPointerCapture(e.pointerId))input.releasePointerCapture(e.pointerId);
        }
        function update(event){
          if(event.pointerId!==e.pointerId)return;
          if(event.type==='pointercancel' || (event.type==='pointermove' && !(event.buttons&1)) || !input.isConnected){
            finish();schedule();return;
          }
          event.preventDefault();event.stopPropagation();track(event);
          if(event.type==='pointerup'){finish();chooseLevel(slider,input);}
        }
        for(const type of ['pointermove','pointerup','pointercancel'])window.addEventListener(type,update,options);
        window.addEventListener('blur',()=>{finish();schedule();},{signal:drag.signal});
      });
      input.addEventListener('click',e=>e.stopPropagation());
      input.addEventListener('input',()=>styleLevel(slider,Number(input.value)));
      input.addEventListener('change',()=>chooseLevel(slider,input));
      input.addEventListener('keydown',e=>{slider.removeAttribute('data-orbital-pointer');if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.key))e.stopPropagation();});
      panel.prepend(slider);
    }
    const input=sliderOwner.querySelector('input');
    input.max=String(state.levels.length-1);
    input.setAttribute('aria-busy',String(!!action));
    if(!sliderOwner._dragging && (!state.probing || action) && !input.matches(':active')) {
      const index=state.levels.indexOf(action?.level || state.current);
      if(index>=0){input.value=String(index);styleLevel(sliderOwner,index);}
    }
    if(state.error && !action) {
      let message=sliderOwner.querySelector('.orbital-effort-note');
      if(!message) {message=document.createElement('small');message.className='orbital-effort-note';message.setAttribute('role','status');sliderOwner.append(message);}
      if(message.textContent!==state.error)message.textContent=state.error;
    } else sliderOwner.querySelector('.orbital-effort-note')?.remove();
  }


  function updateReadout() {
    if (!readout?.isConnected) return;
    const meter=document.querySelector('#ag-context-meter')?.shadowRoot;
    const metric = (ids,pattern) => {
      for (const id of ids) {
        const value=meter?.getElementById(id)?.textContent?.match(pattern);
        if (value) return value[1].replace(/\s+/g,'');
      }
      return '—';
    };
    const speed=metric(['speed-amount','csb-speed-text'],/(\d+(?:[.,]\d+)?)\s*(?:tok(?:en)?s?|t)\s*\/\s*s\b/i);
    const cache=metric(['overflow-cache-val'],/(\d+(?:[.,]\d+)?\s*%)/);
    const context=metric(['badge-pct-val','csb-context-text'],/([<>≈~]?\s*\d+(?:[.,]\d+)?\s*%)/);
    const text=speed+' tok/s · 缓存 '+cache+' · 上下文 '+context;
    if (readout.textContent!==text) readout.textContent=text;
  }

  function syncReadout(composer, conversation) {
    if (!composer || !conversation || composer.closest('[contenteditable="true"]')) {
      if (readout) readout.remove();
      readout=null;
      if (metricTimer) clearInterval(metricTimer);
      metricTimer=0;
      return;
    }
    const card=composer.querySelector('.surface-composer-card') || composer.closest('.surface-composer-card') || composer;
    const controls=[...card.querySelectorAll('[data-testid="permissions-selector-trigger"],[data-testid="permission-selector-trigger"],[data-testid="stop-button"],[data-testid="send-button"]')];
    const button=controls.find(visible);
    if (!readout || !card.contains(readout)) {
      if (readout) readout.remove();
      readout=document.createElement('span');
      readout.className='orbital-readout';
      readout.title='当前会话的生成速度、缓存命中率和上下文用量';
    }
    // A non-interactive sibling on the control row never enters the editor.
    const before=button?.closest('button') || button;
    if (before && !before.parentElement.closest('button,[contenteditable="true"]')) {
      readout.classList.remove('orbital-readout-fallback');
      if (before.previousElementSibling!==readout) before.before(readout);
    } else if (!readout.isConnected) {
      if (card.matches('input,textarea,[contenteditable="true"]')) return;
      readout.classList.add('orbital-readout-fallback');
      card.append(readout);
    }
    updateReadout();
    if(!metricTimer) metricTimer=setInterval(updateReadout,900);
  }

  function sync() {
    if (!document.body) return;
    const composer=[...document.querySelectorAll(composerSelector)].find(visible);
    const view=[...document.querySelectorAll(conversationSelector)].find(visible);
    const home=findHome(composer);
    const trigger=lastMenuTrigger?.isConnected && visible(lastMenuTrigger) ? lastMenuTrigger :
      [...document.querySelectorAll(triggerSelector)].find(visible);
    const themed=!!(home || view || composer && trigger);
    document.documentElement.toggleAttribute('data-orbital-theme',themed);
    document.documentElement.toggleAttribute('data-orbital-chat',themed && !home);
    if (themed) {
      for (const start of [composer,view,home]) {
        for (let el=start; el && el!==document.body; el=el.parentElement) {
          if (!el.hasAttribute('data-orbital-surface')) el.dataset.orbitalSurface='';
        }
      }
    }
    attachHome(home);
    const inConversation=!home && (view || composer?.closest('[data-cascade-id]') ||
      document.querySelector('[data-testid="user-message"],[data-testid="chat-message-user"],[data-markdown-root]'));
    syncReadout(composer,inConversation);
    syncSlider(getPanel(),trigger);
  }

  document.addEventListener('click',retainPickerOnChoice,true);
  document.addEventListener('keydown',retainPickerOnChoice,true);
  document.addEventListener('pointerdown', e=>{
    const trigger=e.target.closest?.(triggerSelector);
    if (trigger) lastMenuTrigger=trigger;
    if(e.isTrusted && menuLease?.modelChoice && e.target.closest?.('.orbital-effort') && getPanel()?.contains(e.target))
      endMenuHandoff(menuLease);
    if (e.isTrusted && !e.target.closest?.('.orbital-effort')) {
      if(selection)selection.keepOpen=false;
      if(menuLease){menuLease.keepOpen=false;endMenuHandoff(menuLease);}
    }
  },true);
  document.addEventListener('keydown',e=>{
    if(e.isTrusted)sliderOwner?.removeAttribute('data-orbital-pointer');
    if(e.key==='Escape'||e.key==='Tab') {
      if(selection)selection.keepOpen=false;
      if(menuLease){menuLease.keepOpen=false;endMenuHandoff(menuLease);}
    }
  },true);
  document.addEventListener('pointerover',e=>{
    if(!e.isTrusted || !menuState?.panel.contains(e.target)) return;
    const row=e.target.closest?.(groupRows);
    if(!row || !menuState.panel.contains(row) || row.closest('.orbital-effort')) return;
    menuState.foreignHover=!rowMatches(row,menuState.key);
    if (menuState.hiddenFlyout) menuState.hiddenFlyout.removeAttribute('data-orbital-probe-options');
    menuState.panel.removeAttribute('data-orbital-probing');
  },true);
  const observer = new MutationObserver(entries=>{
    // Decorate a newly mounted menu before its first paint, including keyboard opens.
    if (!iconPanel?.isConnected) {
      const opened = entries.find(e => e.attributeName === 'aria-expanded' && e.target.matches(triggerSelector));
      if (opened) lastMenuTrigger = opened.target;
      if (lastMenuTrigger?.getAttribute('aria-expanded') === 'true') watchModelIcons(document.querySelector(modelsSelector));
    }
    menuLease?.update();
    for (const entry of entries) {
      if (entry.target.closest?.('.orbital-home-hub,.orbital-effort,.orbital-readout')) continue;
      if(entry.type==='childList' && [...entry.addedNodes,...entry.removedNodes].every(n=>
        n.nodeType===1 && n.matches('.orbital-effort,.orbital-home-hub'))) continue;
      schedule();
      break;
    }
  });
  observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,
    attributeFilter:['aria-expanded','aria-selected','aria-checked','data-state','data-model-label','data-effort','hidden']});
  window.addEventListener('popstate',schedule);
  window.addEventListener('resize',schedule,{passive:true});
  sync();
})();
