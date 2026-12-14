const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = ['settings.js', 'filename.js']
  .map((file) => fs.readFileSync(path.join(__dirname, '../extension', file), 'utf8'))
  .join('\n');
const names = vm.runInNewContext(source + '\nFileNames');
const now = new Date(2026, 0, 2, 3, 4, 59);
const filename = (username, format, ext = 'png') =>
  names.format(format, { username, platform: '小红书', ext }, now);

test('默认使用聊天对象和本地保存时间，精确到分钟', () => {
  assert.equal(filename('小林'), '小林_2026-01-02-0304.png');
  assert.equal(filename('小林', undefined, 'mp4'), '小林_2026-01-02-0304.mp4');
  assert.equal(filename('  '), '未知会话_2026-01-02-0304.png');
});
test('自定义顺序、分隔符、固定文字和媒体类型', () => {
  assert.equal(
    filename('小林', '备份-{平台}-{类型}-{时间}-{用户名}-{日期}', 'webm'),
    '备份-小红书-视频-0304-小林-2026-01-02.webm',
  );
  assert.equal(filename('小林', '{日期} {类型}'), '2026-01-02 图片.png');
  assert.equal(filename('{时间}', '{用户名}'), '{时间}.png');
});
test('拒绝错误模板，损坏的本地偏好回退默认格式', () => {
  for (const invalid of [
    '',
    '  ',
    '..',
    'a/b',
    'a\\b',
    '{用户}',
    '日期}',
    '{日期',
    '{时间}.png',
    'a'.repeat(81),
  ]) {
    assert.ok(names.error(invalid), invalid);
    assert.equal(filename('小林', invalid), '小林_2026-01-02-0304.png');
  }
});
test('名称不能变成路径、隐藏文件、设备名或伪装后缀，长昵称仍保留分钟', () => {
  for (const value of ['../a/b\\c:*?"<>|', '..', '.hidden', 'abc\u202Egpj', ' \x00\x1F']) {
    assert.doesNotMatch(filename(value), /^[. ]|[\\/<>:"|?*\x00-\x1f\u202e]/);
  }
  assert.equal(filename('CON', '{用户名}'), '_CON.png');
  const long = filename('🍊'.repeat(300));
  assert.ok(Buffer.byteLength(long) < 250);
  assert.match(long, /_2026-01-02-0304\.png$/);
});
