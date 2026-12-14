const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../extension/settings.js'), 'utf8');
const settings = vm.runInNewContext(source + '\nWebIM');
const xhs = 'https://www.xiaohongshu.com';
const bili = 'https://message.bilibili.com';

test('两站默认启用，其他来源永不启用', () => {
  assert.equal(settings.enabled({}, xhs), true);
  assert.equal(settings.enabled({}, bili), true);
  assert.equal(settings.enabled({}, xhs + '.example.com'), false);
});

test('站点偏好独立，全局暂停到期只恢复原来启用的站点', () => {
  for (const [off, on] of [
    [xhs, bili],
    [bili, xhs],
  ]) {
    const prefs = { [settings.sites.get(off)]: false, pausedUntil: 2000 };
    assert.equal(settings.enabled(prefs, on, 1999), false);
    assert.equal(settings.enabled(prefs, off, 1999), false);
    assert.equal(settings.enabled(prefs, on, 2000), true);
    assert.equal(settings.enabled(prefs, off, 2000), false);
    assert.equal(settings.enabled({ ...prefs, pausedUntil: 0 }, on, 1000), true);
  }
});
