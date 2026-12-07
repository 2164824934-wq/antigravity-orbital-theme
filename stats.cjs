'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {fileURLToPath} = require('node:url');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return null; }
}

function localDay(date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-');
}

function workspacesFor(row, projectNames) {
  const raw = String(row.workspace_uris || '').trim();
  let candidates;
  try { candidates = JSON.parse(raw); } catch { candidates = raw ? [raw] : []; }
  if (!Array.isArray(candidates)) candidates = [];
  const items = candidates.filter(x => typeof x === 'string' && x.length).map(uri => {
    let label = uri;
    try { label = fileURLToPath(uri); } catch { /* URI can also be a plain path. */ }
    return {id: 'uri:' + uri, label};
  });
  if (items.length) return items;
  if (row.project_id && projectNames.has(row.project_id)) {
    return [{id: 'project:' + row.project_id, label: projectNames.get(row.project_id)}];
  }
  return [{id: 'unassigned', label: '未关联工作区'}];
}

function readIndex(root) {
  const summaries = new Map(), workspaces = new Map(), messages = new Map();
  let indexAvailable = false, messagesAvailable = false, db;
  try {
    const {DatabaseSync} = require('node:sqlite');
    db = new DatabaseSync(path.join(root, 'antigravity', 'conversation_summaries.db'), {readOnly: true});
    const projects = new Map(), dir = path.join(root, 'config', 'projects');
    try {
      for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.json'))) {
        const project = readJson(path.join(dir, name));
        if (project?.id && typeof project.name === 'string') projects.set(project.id, project.name);
      }
    } catch { /* Workspace URIs still work if the optional project directory is absent. */ }
    for (const row of db.prepare('SELECT conversation_id, workspace_uris, project_id, parent_conversation_id, last_modified_time FROM conversation_summaries').all()) {
      const locations = workspacesFor(row, projects);
      for (const item of locations) workspaces.set(item.id, item.label);
      const modified = new Date(String(row.last_modified_time).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1'));
      summaries.set(row.conversation_id, {workspaces: locations.map(w => w.id),
        child: Boolean(row.parent_conversation_id), lastDay: Number.isFinite(+modified) ? localDay(modified) : null});
    }
    indexAvailable = true;
    // These two numeric offset lists identify indexed messages. No message or title text is selected.
    const rows = db.prepare('SELECT conversation_id, CAST(user_step_byte_offsets AS TEXT) AS user_offsets, CAST(agent_step_byte_offsets AS TEXT) AS agent_offsets FROM conversations_fts').all();
    for (const row of rows) {
      let steps = messages.get(row.conversation_id);
      if (!steps) { steps = new Set(); messages.set(row.conversation_id, steps); }
      for (const field of ['user_offsets', 'agent_offsets']) {
        for (const pair of JSON.parse(row[field] || '[]')) {
          if (Number.isInteger(pair[0])) steps.add(pair[0]);
        }
      }
    }
    messagesAvailable = true;
  } catch { /* Some desktop versions do not supply these optional tables or node:sqlite. */ }
  finally { if (db) db.close(); }
  return {summaries, workspaces, messages, indexAvailable, messagesAvailable};
}

function readStats(options = {}) {
  const root = path.join(os.homedir(), '.gemini');
  const dir = path.join(root, 'antigravity');
  const days = [7, 30, 90].includes(Number(options.days)) ? Number(options.days) : 7;
  const workspace = typeof options.workspace === 'string' ? options.workspace : 'all';
  const archive = readJson(path.join(dir, 'token_usage_archive_v2.json'));
  const ledger = readJson(path.join(dir, 'pricing_ledger_v1.json'));
  const index = readIndex(root);
  const dates = [], today = new Date();
  for (let i = days - 1; i >= 0; --i) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i, 12);
    dates.push(localDay(date));
  }
  const selectedDates = new Set(dates);
  const daily = new Map(dates.map(day => [day, 0]));
  const models = new Map(), conversations = new Set(), timeline = new Map();
  const supportsArchive = Boolean(workspace === 'all' && archive?.dailyMapBySource?.desktop);
  const supportsCalls = Boolean(ledger?.calls && (workspace === 'all' || index.indexAvailable));
  const supportsStats = supportsArchive || supportsCalls;
  const supportsModels = supportsArchive && archive?.dailyModelMapBySource?.desktop;
  let total = 0, input = 0, cache = 0, main = 0, children = 0, cacheKnown = false;
  function addModel(label, n, count, uncached, output, cached) {
    if (!label) return;
    const row = models.get(label) || {name: label, tokens: 0, calls: 0, inputTokens: 0, outputTokens: 0, cacheTokens: 0, cacheKnown: false};
    row.tokens += n;
    row.calls += count;
    row.inputTokens += (+uncached || 0) + (+cached || 0);
    row.outputTokens += +output || 0;
    row.cacheTokens += +cached || 0;
    row.cacheKnown = row.cacheKnown || (uncached != null && cached != null);
    models.set(label, row);
  }
  function addDay(day, tokens, newInput, cached, hasCache) {
    total += tokens; input += newInput; cache += cached;
    cacheKnown = cacheKnown || hasCache;
    daily.set(day, daily.get(day) + tokens);
  }
  const accepts = meta => workspace === 'all' || Boolean(meta?.workspaces.includes(workspace));
  if (supportsArchive) {
    for (const day of dates) {
      const entry = archive.dailyMapBySource.desktop[day];
      if (entry) addDay(day, +entry.total || 0, +entry.input || 0, +entry.cache || 0, entry.cache != null);
      for (const [key, row] of Object.entries(archive.dailyModelMapBySource?.desktop?.[day] || {})) {
        addModel(archive.modelMetaByKey?.[key]?.variantLabel || key, +row.total || 0, +row.steps || 0, row.input, row.output, row.cache);
      }
    }
  }
  for (const call of Object.values(ledger?.calls || {})) {
    if (call.source !== 'desktop' || !call.cascadeId) continue;
    const meta = index.summaries.get(call.cascadeId);
    if (!accepts(meta)) continue;
    const day = call.date || (Number.isFinite(call.timestamp) ? localDay(new Date(call.timestamp)) : null);
    if (!day) continue;
    if (Number.isInteger(call.stepIndex)) {
      if (!timeline.has(call.cascadeId)) timeline.set(call.cascadeId, []);
      timeline.get(call.cascadeId).push({step: call.stepIndex, day});
    }
    if (!selectedDates.has(day)) continue;
    conversations.add(call.cascadeId);
    const tokens = +call.totalTokens || 0;
    if (!tokens) continue;
    if (!supportsArchive) addDay(day, tokens, +call.inputTokens || 0, +call.cacheTokens || 0, Boolean(call.hasInputCacheFields));
    if (!supportsModels) addModel(call.model || call.requestedModel, tokens, 1, call.inputTokens, call.outputTokens, call.hasInputCacheFields ? call.cacheTokens : null);
    if (call.parentCascadeId || meta?.child) children += tokens;
    else if (meta) main += tokens;
  }
  for (const [id, meta] of index.summaries) {
    if (accepts(meta) && selectedDates.has(meta.lastDay)) conversations.add(id);
  }
  let messageCount = null, messagesPartial = false;
  if (index.messagesAvailable) {
    messageCount = 0;
    for (const id of conversations) {
      const offsets = index.messages.get(id);
      if (!offsets) { messagesPartial = true; continue; }
      const events = (timeline.get(id) || []).sort((a, b) => a.step - b.step);
      if (!events.length) { if (offsets.size) messagesPartial = true; continue; }
      const lastDay = index.summaries.get(id)?.lastDay || events[events.length - 1].day;
      // A step bracketed by two in-period calls is known to be in that period.
      // If a boundary falls between calls, omit the ambiguous messages and report a lower bound.
      let cursor = 0;
      for (const step of [...offsets].sort((a, b) => a - b)) {
        while (cursor < events.length && events[cursor].step < step) cursor++;
        const right = events[cursor];
        const lo = right?.step === step ? right.day : (events[cursor-1]?.day || events[0].day);
        const hi = right?.day || lastDay;
        if (selectedDates.has(lo) && selectedDates.has(hi)) messageCount++;
        else if (selectedDates.has(lo) || selectedDates.has(hi)) messagesPartial = true;
      }
    }
  }
  const ranking = [...models.values()].sort((a, b) => b.tokens - a.tokens || b.calls - a.calls);
  const frequent = [...ranking].sort((a, b) => b.calls - a.calls || b.tokens - a.tokens)[0];
  return {days, workspace, workspaces: [...index.workspaces].map(([id, label]) => ({id, label})),
    conversations: index.indexAvailable || supportsCalls ? conversations.size : null,
    messages: messageCount, messagesPartial,
    tokens: supportsStats ? total : null, cacheRatio: cacheKnown && input + cache ? cache / (input + cache) : null,
    mostUsedModel: frequent?.name || null, mainRatio: main + children ? main / (main + children) : null,
    mainTokens: main, childTokens: children, models: ranking,
    daily: dates.map(date => ({date, tokens: supportsStats ? daily.get(date) : null})),
    plan: archive?.planStatus?.tierName || null,
    available: supportsStats, asOf: archive?.updatedAt || ledger?.updatedAt || null};
}

module.exports = {readStats};
if (require.main === module) {
  process.stdout.write(JSON.stringify(readStats({days: process.argv[2], workspace: process.argv[3]})));
}
