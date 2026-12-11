'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { Script } = require('node:vm');

const begin = '\n/* Antigravity Orbital Theme 1 BEGIN */\n';
const end = '/* Antigravity Orbital Theme 1 END */\n';
const entry = 'dist/main.js';
const desktopVersions = new Set(['2.36.0', '2.39.0']);
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const checked = (condition, message) => { if (!condition) throw new Error(message); };

function archive(buffer) {
  const pickleSize = buffer.readUInt32LE(4);
  const jsonSize = buffer.readUInt32LE(12);
  const body = 8 + pickleSize;
  checked(buffer.readUInt32LE(0) === 4 && pickleSize === buffer.readUInt32LE(8) + 4 &&
    jsonSize + 16 <= body && body <= buffer.length, 'Unsupported ASAR header.');
  const header = JSON.parse(buffer.subarray(16, 16 + jsonSize).toString('utf8'));
  const members = new Map();
  function visit(directory, prefix) {
    for (const [name, value] of Object.entries(directory)) {
      checked(name !== '.' && name !== '..' && !/[\\/:]/.test(name), 'Invalid member name.');
      const key = prefix + name;
      members.set(key, value);
      if (value.files) visit(value.files, key + '/');
      if (value.offset !== undefined) {
        const offset = Number(value.offset);
        checked(Number.isSafeInteger(offset) && offset >= 0 && Number.isSafeInteger(value.size) &&
          value.size >= 0 && body + offset + value.size <= buffer.length, 'Invalid member extent: ' + key);
      }
    }
  }
  visit(header.files, '');
  function content(key) {
    const item = members.get(key);
    checked(item && item.offset !== undefined, 'Missing packed member: ' + key);
    const start = body + Number(item.offset);
    return buffer.subarray(start, start + item.size);
  }
  return { buffer, header, body, members, content };
}

function integrity(bytes, spec) {
  checked(spec && spec.algorithm === 'SHA256' && Number.isSafeInteger(spec.blockSize) && spec.blockSize > 0,
    'Unsupported ASAR member integrity format.');
  const blocks = [];
  for (let at = 0; at < bytes.length; at += spec.blockSize)
    blocks.push(digest(bytes.subarray(at, at + spec.blockSize)));
  if (!bytes.length) blocks.push(digest(bytes));
  return { ...spec, hash: digest(bytes), blocks };
}

function verify(asar, unpackedRoot) {
  let packed = 0, unpacked = 0;
  for (const [name, spec] of asar.members) {
    if (spec.offset === undefined && !spec.unpacked) continue;
    if (spec.files) continue;
    const data = spec.unpacked ? fs.readFileSync(path.join(unpackedRoot, name)) : asar.content(name);
    checked(data.length === spec.size && isDeepStrictEqual(integrity(data, spec.integrity), spec.integrity),
      'Member content verification failed: ' + name);
    if (spec.unpacked) unpacked++;
    else packed++;
  }
  return { packed, unpacked };
}

function replaceMain(previous, code) {
  const old = previous.members.get(entry);
  const start = Number(old.offset);
  const delta = code.length - old.size;
  const after = previous.body + start + old.size;
  const modified = archive(previous.buffer);
  const next = modified.members.get(entry);
  next.size = code.length;
  next.integrity = integrity(code, old.integrity);
  for (const [name, item] of modified.members) {
    if (name !== entry && item.offset !== undefined && Number(item.offset) >= start + old.size)
      item.offset = String(Number(item.offset) + delta);
  }

  const json = Buffer.from(JSON.stringify(modified.header));
  const padded = Math.ceil(json.length / 4) * 4;
  const header = Buffer.alloc(16 + padded);
  header.writeUInt32LE(4, 0);
  header.writeUInt32LE(8 + padded, 4);
  header.writeUInt32LE(4 + padded, 8);
  header.writeUInt32LE(json.length, 12);
  json.copy(header, 16);
  const result = archive(Buffer.concat([header, previous.buffer.subarray(previous.body, previous.body + start),
    code, previous.buffer.subarray(after)]));
  checked(previous.members.size === result.members.size, 'Member count changed.');
  for (const [name, item] of previous.members) {
    const other = result.members.get(name);
    checked(other, 'Missing preserved member: ' + name);
    if (name === entry || item.files) continue;
    const left = { ...item }, right = { ...other };
    delete left.offset;
    delete right.offset;
    checked(isDeepStrictEqual(left, right) &&
      (item.offset === undefined || previous.content(name).equals(result.content(name))),
      'Unrelated member changed: ' + name);
  }
  return result;
}

function marker(host, hash) {
  return begin + 'try {\n' +
    '  const file = ' + JSON.stringify(host) + ';\n' +
    '  const actual = require("node:crypto").createHash("sha256").update(require("node:fs").readFileSync(file)).digest("hex");\n' +
    '  if (actual === "' + hash + '") require(file).start(require("./utils"), require("electron"), require("./loadingOverlay"));\n' +
    '} catch (error) { console.warn("[Antigravity orbital theme]", error.message); }\n' + end;
}

function splitMarker(text) {
  const i = text.indexOf(begin), j = text.indexOf(end);
  if (i === -1 && j === -1) return { clean: text, marker: '' };
  checked(i >= 0 && j > i && i === text.lastIndexOf(begin) && j === text.lastIndexOf(end),
    'Ambiguous theme markers. The archive was left in place.');
  return { clean: text.slice(0, i) + text.slice(j + end.length), marker: text.slice(i, j + end.length) };
}

function atomic(file, bytes, expected) {
  const temporary = path.join(path.dirname(file), '.orbital-theme-' + crypto.randomUUID() + '.tmp');
  try {
    fs.writeFileSync(temporary, bytes, {flag:'wx'});
    checked(digest(bytes) === digest(fs.readFileSync(temporary)), 'Staging verification failed.');
    if (expected) checked(digest(fs.readFileSync(file)) === expected, 'Archive changed during installation. Retry.');
    fs.renameSync(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

function backup(dir, buffer) {
  const sha = digest(buffer);
  const dest = path.join(dir, sha + '.asar');
  if (!fs.existsSync(dest)) atomic(dest, buffer);
  checked(digest(fs.readFileSync(dest)) === sha, 'Backup hash verification failed.');
  return sha;
}

function loadState(file) {
  if (!fs.existsSync(file)) return { variants: {} };
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  checked(state && state.variants && typeof state.variants === 'object', 'Invalid theme management state.');
  return state;
}

function run() {
  const [action, file, backupDirectory, hostFile, previousHash, installedHash] = process.argv.slice(2);
  checked(['status','check','install','restore','rollback'].includes(action) && file && backupDirectory &&
    path.basename(file).toLowerCase() === 'app.asar', 'Use the supplied setup script.');
  const appPath = path.resolve(file);
  const dir = path.resolve(backupDirectory);
  const stateFile = path.join(dir, 'state-' + digest(Buffer.from(appPath.toLowerCase())).slice(0, 20) + '.json');
  const lockFile = stateFile + '.lock';
  const host = hostFile && path.resolve(hostFile);
  const unpackedRoot = appPath + '.unpacked';
  let lock;
  if (action !== 'check' && action !== 'status') {
    fs.mkdirSync(dir, {recursive:true});
    lock = fs.openSync(lockFile, 'wx');
  }
  try {
    const before = archive(fs.readFileSync(appPath));
    const pkg = JSON.parse(before.content('package.json'));
    checked(pkg.name === 'antigravity', 'This is not an Antigravity desktop installation.');
    if (action === 'status') {
      const { marker } = splitMarker(before.content(pkg.main).toString('utf8'));
      console.log(JSON.stringify({version:pkg.version, theme:!!marker}));
      return;
    }
    if (!desktopVersions.has(pkg.version) && action === 'restore' && pkg.main && !splitMarker(before.content(pkg.main).toString('utf8')).marker) {
      console.log(JSON.stringify({action, theme:false, version:pkg.version}));
      return;
    }
    checked(desktopVersions.has(pkg.version) && pkg.main === entry,
      'Supported Antigravity desktop versions: ' + [...desktopVersions].join(', ') + '. Archive left in place.');
    for (const required of ['dist/utils.js','dist/loadingOverlay.js']) {
      checked(before.members.has(required), 'Unavailable desktop integration: ' + required);
    }
    const counts = verify(before, unpackedRoot);
    const original = before.content(entry);
    const source = original.toString('utf8');
    checked(original.equals(Buffer.from(source)), 'Main entry is not UTF-8.');
    const parts = splitMarker(source);
    const current = digest(before.buffer);
    const state = loadState(stateFile);
    const existing = Object.values(state.variants).find(v => v.marker === digest(Buffer.from(parts.marker)));
    if (action === 'check' || (action === 'restore' && !parts.marker)) {
      console.log(JSON.stringify({appPath, ...counts, theme: !!parts.marker, managed:!!existing, sha256: current}));
      return;
    }
    if (parts.marker) checked(existing, 'This marker does not match a recorded installation. Archive left in place.');
    if (action === 'rollback') {
      checked(/^[a-f0-9]{64}$/.test(previousHash) && current === installedHash && state.variants[current],
        'Rollback skipped because the archive changed during setup.');
      const bytes = fs.readFileSync(path.join(dir, previousHash + '.asar'));
      checked(digest(bytes) === previousHash, 'Rollback backup verification failed.');
      verify(archive(bytes), unpackedRoot);
      atomic(appPath, bytes, current);
      return;
    }
    let target, expectedBase;
    if (action === 'install') {
      const newMarker = marker(host, digest(fs.readFileSync(host)));
      if (newMarker === parts.marker) { console.log(JSON.stringify({action, sha256:current, unchanged:true})); return; }
      if (parts.marker) backup(dir, before.buffer);
      const cleanArchive = parts.marker ? replaceMain(before, Buffer.from(parts.clean)).buffer : before.buffer;
      expectedBase = backup(dir, cleanArchive);
      const code = Buffer.from(parts.clean + newMarker);
      new Script(code.toString('utf8'), {filename:entry});
      target = replaceMain(before, code);
      state.variants[digest(target.buffer)] = {base:expectedBase, marker:digest(Buffer.from(newMarker))};
      atomic(stateFile, Buffer.from(JSON.stringify(state, null, 2)));
    } else if (state.variants[current]) {
      expectedBase = state.variants[current].base;
      const bytes = fs.readFileSync(path.join(dir, expectedBase + '.asar'));
      checked(digest(bytes) === expectedBase, 'Backup hash verification failed.');
      target = archive(bytes);
    } else {
      // Another customization changed this build after theme installation.
      // Retain that customization by excising just the known marked fragment.
      backup(dir, before.buffer);
      target = replaceMain(before, Buffer.from(parts.clean));
    }
    const targetCounts = verify(target, unpackedRoot);
    atomic(appPath, target.buffer, current);
    checked(digest(fs.readFileSync(appPath)) === digest(target.buffer), 'Installed archive verification failed.');
    console.log(JSON.stringify({action, appPath, ...targetCounts, sha256:digest(target.buffer), original:expectedBase || null}));
  } finally {
    if (lock !== undefined) { fs.closeSync(lock); fs.unlinkSync(lockFile); }
  }
}
try { run(); } catch (error) { console.error(error.message); process.exitCode = 1; }
