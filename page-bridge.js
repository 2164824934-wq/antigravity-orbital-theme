(() => {
  if (window.orbitalStats) return;
  const pending = new Map();
  let sequence = 0;
  function readStats(query = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('本机统计暂时没有响应'));
      }, 12000);
      pending.set(id, {query: {days: query.days, workspace: query.workspace}, resolve, reject, timer});
      console.debug('orbital:read:' + id);
    });
  }
  const selectorText = (el, sel) => (el.querySelector(sel)?.textContent || '').trim();
  function meterRoots() {
    return ['ag-context-meter','ag-context-meter-modal-host','ag-context-meter-radial-host']
      .map(id => document.getElementById(id)?.shadowRoot).filter(Boolean);
  }
  function currentQuota() {
    const groups = new Map();
    function addPool(name, box, priority) {
      if (!name || !box) return;
      const periods = [];
      let rows = box.querySelectorAll('.quota-bucket-row');
      if (!rows.length) rows = box.querySelectorAll('.ctx-pool-summary-row, .quota-pool-compact-row');
      for (const row of rows) {
        const label = selectorText(row,'.quota-bucket-name, .ctx-pool-summary-win, .quota-compact-win');
        if (!label) continue;
        const value = selectorText(row,'.quota-pct-num, .ctx-pool-summary-pct, .quota-compact-val').match(/(\d+(?:\.\d+)?)\s*%/);
        const resetText = selectorText(row,'.quota-reset-span, .ctx-pool-summary-reset');
        periods.push({label, remainingPercent:value ? Math.min(100,Number(value[1])) : null, resetText});
      }
      const previous = groups.get(name);
      if (!previous || priority > previous.priority || (priority === previous.priority && periods.length > previous.periods.length)) {
        groups.set(name,{name, periods, priority});
      }
    }
    for (const root of meterRoots()) {
      addPool(selectorText(root,'#quota-cur-pool'),root.querySelector('#quota-cur-buckets'),2);
      addPool(selectorText(root,'#ctx-pools-cur-pool'),root.querySelector('#ctx-pools-cur-buckets'),1);
      for (const card of root.querySelectorAll('.quota-pool-card')) {
        addPool(selectorText(card,'.quota-pool-title'),card,card.classList.contains('ctx-pool-summary-card') ? 1 : 2);
      }
    }
    return {groups:[...groups.values()].map(({name,periods})=>({name,periods}))};
  }
  function openUsage() {
    const trigger = document.querySelector('[data-testid="context-usage-indicator"]');
    if (trigger) {trigger.click(); return true;}
    for (const root of meterRoots()) {
      const control = root.querySelector('#csb-group-quota, #badge-quota');
      if (control) {control.click(); return true;}
    }
    const model = document.querySelector('[data-testid="model-selector-trigger"]');
    if (model) {model.click(); return true;}
    return false;
  }
  async function readQuota(opts) {
    if (opts?.refresh || opts === true) {
      for (const root of meterRoots()) {
        const refresh = root.querySelector('#btn-quota-refresh');
        if (refresh && !refresh.disabled) {refresh.click(); await new Promise(r=>setTimeout(r,650)); break;}
      }
    }
    return currentQuota();
  }
  window.orbitalStats = Object.freeze({readStats,readQuota,openUsage});
  window.orbitalReadStats = readStats;
  window.__orbitalTake = id => pending.get(id)?.query;
  window.__orbitalAnswer = (id, result, failure) => {
    const request = pending.get(id);
    if (!request) return;
    pending.delete(id);
    clearTimeout(request.timer);
    if (failure) request.reject(new Error(failure)); else request.resolve(result);
  };
})();
