// 直接加载发行文件。通过路由拦截替换测试站点，浏览器内不登录账号。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const extension = path.resolve(process.env.EXTENSION_DIR || 'extension');
const popupURL = 'chrome-extension://njgdldpflkmfjbjljohenkgcapflalko/popup/index.html';
const png = fs.readFileSync(path.join(extension, 'icons/icon128.png'));
const { execFileSync } = require('node:child_process');
const video = execFileSync('ffmpeg', [
  '-loglevel',
  'error',
  '-nostdin',
  '-f',
  'lavfi',
  '-i',
  'testsrc2=size=120x80:rate=12',
  '-t',
  '1',
  '-c:v',
  'libx264',
  '-an',
  '-movflags',
  'frag_keyframe+empty_moov',
  '-f',
  'mp4',
  'pipe:1',
]);
const pages = new Map([
  ['https://www.xiaohongshu.com/chat/test', 'xiaohongshu'],
  ['https://message.bilibili.com/', 'bilibili'],
]);

async function until(fn, label) {
  const end = Date.now() + 6000;
  do {
    const value = await fn();
    if (value) return value;
    await delay(50);
  } while (Date.now() < end);
  assert.fail('等待超时：' + label);
}

// Chrome 无障碍树能看到封闭 Shadow DOM 中的按钮，点击仍经真实鼠标事件。
async function button(page, name) {
  const client = await page.context().newCDPSession(page);
  try {
    return await until(async () => {
      const { nodes } = await client.send('Accessibility.getFullAXTree');
      const match = nodes.find(
        (n) =>
          n.role.value === 'button' &&
          n.name.value === name &&
          !n.properties?.some((p) => p.name === 'disabled' && p.value.value),
      );
      if (!match) return;
      const { model } = await client.send('DOM.getBoxModel', {
        backendNodeId: match.backendDOMNodeId,
      });
      const [left, top, , , right, bottom] = model.border;
      return { x: (left + right) / 2, y: (top + bottom) / 2 };
    }, name);
  } finally {
    await client.detach();
  }
}
async function click(page, name) {
  const { x, y } = await button(page, name);
  await page.mouse.click(x, y);
}

async function dispatch(page, type, image = true) {
  return page.evaluate(
    async ({ type, image }) => {
      const data = new DataTransfer();
      if (image) {
        const blob = await (await fetch('/test.png')).blob();
        data.items.add(new File([blob], '示例.png', { type: 'image/png' }));
      } else data.setData('text/plain', '保留文字');
      const opts = { bubbles: true, cancelable: true };
      const event =
        type === 'paste'
          ? new ClipboardEvent(type, { ...opts, clipboardData: data })
          : new DragEvent(type, { ...opts, dataTransfer: data });
      return document.querySelector('[contenteditable]').dispatchEvent(event);
    },
    { type, image },
  );
}

test('Chrome 加载原样扩展，在隔离的双站页面验证', async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'better-webim-'));

  const downloads = path.join(base, 'downloads');
  const profile = path.join(base, 'profile');
  fs.mkdirSync(downloads);
  fs.mkdirSync(path.join(profile, 'Default'), { recursive: true });
  fs.writeFileSync(
    path.join(profile, 'Default', 'Preferences'),
    JSON.stringify({
      download: {
        default_directory: downloads,
        prompt_for_download: false,
        directory_upgrade: true,
      },
    }),
  );
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    args: [
      '--disable-extensions-except=' + extension,
      '--load-extension=' + extension,
      '--use-mock-keychain',
    ],
  });
  t.after(async () => {
    await context.close();
    fs.rmSync(base, { recursive: true, force: true });
  });
  // Playwright 默认将所有下载改名为 UUID，恢复 Chrome 的真实文件名和目录策略。
  const cdp = await context.browser().newBrowserCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'default' });
  console.log('Chromium', context.browser().version());
  const errors = [];
  context.on('weberror', (e) => errors.push(e.error().message));
  await context.route('https://**/*', (route) => {
    const url = new URL(route.request().url());
    const fixture = pages.get(url.origin + url.pathname);
    if (fixture)
      return route.fulfill({ path: path.join(__dirname, 'fixtures', fixture + '.html') });
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (url.pathname.endsWith('test.png') || url.pathname.endsWith('48w.webp'))
      return route.fulfill({ headers, body: png, contentType: 'image/png' });
    if (url.pathname === '/test.mp4')
      return route.fulfill({ headers, body: video, contentType: 'video/mp4' });
    return route.abort();
  });
  const [popup, xhs, bili] = await Promise.all([
    context.pages()[0],
    context.newPage(),
    context.newPage(),
  ]);
  for (const page of [popup, xhs, bili]) page.setDefaultTimeout(6000);
  await Promise.all([
    popup.goto(popupURL),
    xhs.goto([...pages.keys()][0]),
    bili.goto([...pages.keys()][1] + '#/whisper/mid42'),
  ]);
  const picker = xhs.locator('[data-xhs-pick]');
  const storage = () => popup.evaluate(() => chrome.storage.local.get());
  const status = (text) => popup.getByText(text, { exact: true }).waitFor();
  const off = (page) => page.waitForFunction(() => !document.querySelector(':modal'));

  if (process.env.EXTENSION_DIR) {
    await t.test('离线指南图片齐全，窄窗口可读', async () => {
      const guide = await context.newPage();
      const { pathToFileURL } = require('node:url');
      await guide.goto(pathToFileURL(path.join(extension, '先看这里.html')).href);
      await guide.setViewportSize({ width: 375, height: 780 });
      assert.ok(
        await guide.evaluate(
          () =>
            document.images.length === 3 &&
            [...document.images].every((i) => i.complete && i.naturalWidth),
        ),
      );
      assert.ok(await guide.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await guide.close();
    });
  }
  await t.test('默认同时开启，保存开关偏好，关闭时放行粘贴和拖放', async () => {
    await status('已开启 2 个站点');
    assert.equal(
      await popup.locator('#version').textContent(),
      'v' + require('../package.json').version,
    );
    await picker.waitFor();
    if (process.env.CAPTURE_DOCS)
      await popup.locator('body').screenshot({ path: 'extension/help/popup.png' });
    await popup.locator('#xiaohongshu').click();
    await picker.waitFor({ state: 'detached' });
    assert.equal(await dispatch(xhs, 'paste'), true);
    assert.equal(await dispatch(xhs, 'drop'), true);
    assert.equal(await dispatch(bili, 'paste'), false);
    await click(bili, '取消');
    await popup.reload();
    await status('已开启 1 个站点');
    assert.equal(await popup.locator('#xiaohongshu').isChecked(), false);
    await xhs.reload();
    await popup.getByText('15 分钟').click();
    await status('立即恢复');
    await popup.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await popup.locator('#help summary').click();
    assert.ok(
      await popup.evaluate(
        () => document.body.scrollWidth === 352 && document.body.offsetHeight < 600,
      ),
    );
    if (process.env.SCREENSHOT_DIR)
      await popup
        .locator('body')
        .screenshot({ path: path.join(process.env.SCREENSHOT_DIR, 'dark.png') });
    await popup.locator('#help summary').click();
    assert.ok(Math.abs((await storage()).pausedUntil - Date.now() - 900000) < 5000);
    assert.equal(await dispatch(bili, 'paste'), true);
    await popup.locator('#resume').click();
    await status('已开启 1 个站点');
    assert.equal(await picker.count(), 0);
    await popup.locator('#xiaohongshu').click();
    await picker.waitFor();
  });

  await t.test('预览时暂停，关闭预览，到期恢复，不重复注入', async () => {
    assert.equal(await dispatch(xhs, 'paste'), false);
    await button(xhs, '发送图片');
    if (process.env.CAPTURE_DOCS)
      await xhs.screenshot({
        path: 'extension/help/preview.png',
        clip: { x: 370, y: 165, width: 540, height: 390 },
      });
    await popup.getByText('1 小时', { exact: true }).click();
    await picker.waitFor({ state: 'detached' });
    await off(xhs);
    assert.equal(await xhs.getAttribute('body', 'data-uploads'), '0');
    assert.ok(Math.abs((await storage()).pausedUntil - Date.now() - 3600000) < 5000);
    await popup.evaluate(() => chrome.storage.local.set({ pausedUntil: Date.now() + 350 }));
    await picker.waitFor();
    await status('已开启 2 个站点');
    assert.equal(await picker.count(), 1);
    assert.equal(await dispatch(xhs, 'paste', false), true);
    assert.equal(await dispatch(bili, 'paste', false), true);
  });

  await t.test('上传后关闭再开启，旧任务不能发出，新拖入只发送一次', async () => {
    await xhs.evaluate(() => (window.delayed = true));
    const chooser = xhs.waitForEvent('filechooser');
    await picker.click();
    await (await chooser).setFiles({ name: '截图.png', mimeType: 'image/png', buffer: png });
    await click(xhs, '发送图片');
    await xhs.waitForFunction(() => !!window.finish);
    await popup.locator('#xiaohongshu').click();
    await picker.waitFor({ state: 'detached' });
    await off(xhs);
    await popup.locator('#xiaohongshu').click();
    await picker.waitFor();
    await xhs.evaluate(() => {
      window.delayed = false;
      window.finish();
    });
    assert.equal(await dispatch(xhs, 'drop'), false);
    assert.equal(await xhs.getAttribute('body', 'data-calls'), '0');
    await click(xhs, '发送图片');
    await off(xhs);
    assert.equal(await xhs.getAttribute('body', 'data-calls'), '1');
  });

  await t.test('B 站独立关闭、恢复，粘贴只在确认后交给原生选图框', async () => {
    await popup.locator('#bilibili').click();
    await status('已开启 1 个站点');
    assert.equal(await dispatch(bili, 'drop'), true);
    assert.equal(await picker.count(), 1);
    await popup.locator('#bilibili').click();
    await status('已开启 2 个站点');
    assert.equal(await dispatch(bili, 'paste'), false);
    assert.equal(await bili.getAttribute('body', 'data-calls'), '0');
    await click(bili, '发送图片');
    await off(bili);
    assert.equal(await bili.getAttribute('body', 'data-calls'), '1');
  });

  // 只替换测试浏览器隔离世界的剪贴板写入终点，避免覆盖使用者的剪贴板。
  for (const page of [xhs, bili]) {
    const client = await context.newCDPSession(page);
    const worlds = [];
    client.on('Runtime.executionContextCreated', ({ context }) => worlds.push(context));
    await client.send('Runtime.enable');
    const world = worlds.find((w) => w.origin.includes('njgdldpflkmfjbjljohenkgcapflalko'));
    assert.ok(world, JSON.stringify(worlds));
    const { exceptionDetails } = await client.send('Runtime.evaluate', {
      contextId: world.id,
      expression: `
        navigator.clipboard.write=async ([item])=>{
          const png=await item.getType('image/png');
          const bitmap=await createImageBitmap(png);
          document.body.dataset.copied=png.type+':'+bitmap.width+'x'+bitmap.height;
          bitmap.close();
        };
        navigator.clipboard.writeText=async text=>document.body.dataset.copiedPath=text;
      `,
    });
    assert.equal(exceptionDetails, undefined);
    await client.detach();
  }

  for (const [page, selector, dir, data] of [
    [bili, 'img', 'B站私信', png],
    [xhs, '.xhs-im-bubble__image', '小红书私信', png],
    [xhs, '.xhs-im-bubble__video-cover', '小红书私信', video],
  ]) {
    await t.test(dir + ' · ' + selector + ' 点击保存后比对目录和文件内容', async () => {
      await page.bringToFront();
      await page.locator(selector).hover();
      if (data === png) {
        await click(page, '复制图片');
        await page.waitForFunction(() => document.body.dataset.copied === 'image/png:128x128');
        await page.locator(selector).hover();
      } else {
        const client = await context.newCDPSession(page);
        const { nodes } = await client.send('Accessibility.getFullAXTree');
        await client.detach();
        const labels = nodes.filter((n) => n.role.value === 'button').map((n) => n.name.value);
        assert.ok(labels.includes('保存') && labels.includes('复制路径'));
        assert.ok(!labels.includes('复制文件') && !labels.includes('复制图片'));
      }
      await click(page, '保存');
      await button(page, '在文件夹中显示');
      const items = await popup.evaluate(() => chrome.downloads.search({ state: 'complete' }));
      const item = items.find(
        (i) =>
          i.filename.endsWith(data === png ? '.png' : '.mp4') &&
          path.basename(path.dirname(i.filename)) === dir,
      );
      assert.ok(item, JSON.stringify(items.map((i) => i.filename)));
      assert.equal(
        fs.realpathSync(path.dirname(item.filename)),
        fs.realpathSync(path.join(downloads, dir)),
      );
      const [username, stamp] = path.parse(item.filename).name.split('_');
      assert.equal(username, page === bili ? '小河' : '测试会话');
      assert.match(stamp, /^\d{4}-\d{2}-\d{2}-\d{4}$/);
      assert.deepEqual(fs.readFileSync(item.filename), data);
      await click(page, '复制路径');
      await page.waitForFunction(
        (path) => document.body.dataset.copiedPath === path,
        item.filename,
      );
    });
  }

  await t.test('视频工具栏复制路径复用已有下载，不会重复保存', async () => {
    await xhs.evaluate(() => delete document.body.dataset.copiedPath);
    await xhs.keyboard.press('Escape');
    await xhs.locator('.xhs-im-bubble__video-cover').hover();
    await click(xhs, '复制路径');
    await xhs.waitForFunction(() => document.body.dataset.copiedPath?.endsWith('.mp4'));
    const saved = await popup.evaluate(() => chrome.downloads.search({ state: 'complete' }));
    assert.equal(saved.length, 3);
    assert.equal(
      await xhs.getAttribute('body', 'data-copied-path'),
      saved.find((i) => i.filename.endsWith('.mp4')).filename,
    );
  });

  const downloadsList = () => popup.evaluate(() => chrome.downloads.search({ state: 'complete' }));
  const saveBili = async (selector = '[data-msg-key="in"] img') => {
    await bili.bringToFront();
    await bili.keyboard.press('Escape');
    await bili.locator(selector).hover();
    await click(bili, '保存');
  };

  await t.test('在弹窗编辑模板，修改后直接用于已打开的会话', async () => {
    await popup.bringToFront();
    await popup.emulateMedia({ colorScheme: 'light' });
    assert.equal(await popup.locator('#auto').getAttribute('aria-pressed'), 'true');
    assert.equal(await popup.locator('#example').textContent(), '小林_2026-12-14-1945.png');
    await popup.locator('#naming summary').click();
    const field = popup.locator('#template');
    await field.fill('../{无效}');
    assert.equal(await popup.locator('#apply').isDisabled(), true);
    await field.fill('{平台}_{用户名}-');
    await popup.getByRole('button', { name: '类型', exact: true }).click();
    assert.equal(await field.inputValue(), '{平台}_{用户名}-{类型}');
    assert.match(await popup.locator('#preview').textContent(), /小红书_小林-图片.png/);
    if (process.env.SCREENSHOT_DIR)
      await popup
        .locator('body')
        .screenshot({ path: path.join(process.env.SCREENSHOT_DIR, 'editor.png') });
    assert.ok(
      await popup.evaluate(
        () => document.body.offsetHeight <= 600 && document.body.scrollWidth === 352,
      ),
    );
    await popup.locator('#apply').click();
    await until(
      async () => (await storage()).filenameTemplate === '{平台}_{用户名}-{类型}',
      '保存模板',
    );
    await saveBili();
    await button(bili, '在文件夹中显示');
    const files = await downloadsList();
    assert.equal(files.length, 4);
    assert.ok(files.some((i) => path.basename(i.filename) === 'B站_小河-图片.png'));
  });

  await t.test('同名的不同消息交给 Chrome 自动编号，不覆盖原图', async () => {
    await bili.evaluate(() => {
      const row = document.querySelector('[data-msg-key="in"]');
      const copy = row.cloneNode(true);
      copy.dataset.msgKey = 'another';
      row.after(copy);
    });
    await saveBili('[data-msg-key="another"] img');
    await button(bili, '在文件夹中显示');
    const files = await downloadsList();
    assert.equal(files.length, 5);
    const names = files.map((i) => path.basename(i.filename));
    assert.ok(names.includes('B站_小河-图片 (1).png'), JSON.stringify(names));
    assert.ok(names.includes('B站_小河-图片.png'));
  });

  await t.test('每次询问保留模板，重复保存仍询问，取消不自动下载', async () => {
    await popup.locator('#ask').click();
    await until(async () => (await storage()).askBeforeSave, '切换每次询问');
    await popup.reload();
    await status('已开启 2 个站点');
    assert.equal(await popup.locator('#ask').getAttribute('aria-pressed'), 'true');
    assert.equal(await popup.locator('#template').inputValue(), '{平台}_{用户名}-{类型}');
    // 无头测试不能操控系统保存窗口。仅替换选择路径这一步，保留 Chrome 实际下载。
    const worker = context.serviceWorkers()[0];
    await worker.evaluate(() => {
      const download = chrome.downloads.download;
      self.dialogs = [];
      chrome.downloads.download = async (options) => {
        self.dialogs.push({ saveAs: options.saveAs, filename: options.filename });
        if (self.dialogs.length === 2) throw Error('User canceled');
        return download({ ...options, saveAs: false, filename: '其他目录/手动改名.png' });
      };
      self.restoreDownload = () => (chrome.downloads.download = download);
    });
    try {
      await saveBili();
      await button(bili, '在文件夹中显示');
      const files = await downloadsList();
      assert.equal(files.length, 6);
      const renamed = files.find((i) => path.basename(i.filename) === '手动改名.png');
      assert.ok(renamed);
      await bili.keyboard.press('Escape');
      await bili.locator('[data-msg-key="in"] img').hover();
      await click(bili, '复制路径');
      await bili.waitForFunction(
        (name) => document.body.dataset.copiedPath === name,
        renamed.filename,
      );
      await saveBili();
      const client = await context.newCDPSession(bili);
      await until(async () => {
        const { nodes } = await client.send('Accessibility.getFullAXTree');
        return nodes.some((n) => n.name?.value === '已取消保存');
      }, '取消保存提示');
      await client.detach();
      const requests = await worker.evaluate(() => self.dialogs);
      assert.deepEqual(requests, Array(2).fill({ saveAs: true, filename: 'B站_小河-图片.png' }));
      assert.equal((await downloadsList()).length, 6);
    } finally {
      await worker.evaluate(() => self.restoreDownload());
    }
    await popup.locator('#auto').click();
    await popup.locator('#naming summary').click();
    await popup.locator('#reset').click();
    await popup.locator('#apply').click();
    await until(
      async () => (await storage()).filenameTemplate === '{用户名}_{日期}-{时间}',
      '恢复默认模板',
    );
    assert.equal((await storage()).askBeforeSave, false);
  });

  await t.test('引用只写入输入框，离开会话移除按钮', async () => {
    await xhs.locator('.xhs-im-bubble__video-cover').hover();
    await click(xhs, '引用');
    assert.equal(await xhs.getAttribute('body', 'data-quoted'), 'video');
    assert.equal(await xhs.getAttribute('body', 'data-calls'), '1');
    await xhs.evaluate(() => history.pushState({}, '', '/explore'));
    await picker.waitFor({ state: 'detached' });
    assert.equal(await dispatch(xhs, 'paste'), true);
  });
  assert.deepEqual(errors, []);
});
