'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { installWindowSplash } = require('../window-splash.cjs');

test('native loading overlay keeps the window-control options on a fallback', () => {
  const calls = [];
  const loading = {
    attachLoadingOverlay(...args) {
      calls.push({receiver:this, args});
      return 'native result';
    }
  };
  const localWindow = {};
  const remoteWindow = {};
  let enabled = false;
  const utils = {
    getLocalHubWindows: () => [localWindow],
    getHubWebContents: () => null
  };
  installWindowSplash(loading, utils, {}, () => enabled, '');
  const options = {customWindowControls:true};
  const args = [localWindow, '#ededed', '#161218', options];
  assert.equal(loading.attachLoadingOverlay(...args), 'native result');
  enabled = true;
  loading.attachLoadingOverlay(remoteWindow, args[1], args[2], options);
  loading.attachLoadingOverlay(...args);
  assert.equal(calls.length, 3);
  for (const call of calls) {
    assert.equal(call.receiver, loading);
    assert.equal(call.args[3], options);
  }
  assert.deepEqual(calls.map(call => call.args[0]), [localWindow, remoteWindow, localWindow]);
  // Earlier desktop clients pass only three arguments.
  loading.attachLoadingOverlay(...args.slice(0, 3));
  assert.equal(calls[3].args.length, 3);
});
