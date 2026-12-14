// Node 22+. 只验证本地数据和替身，不登录或连接真实私信。
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const { createHash } = require('node:crypto');
const source = (file) => fs.readFileSync(path.resolve(__dirname, '../extension', file), 'utf8');
const jpg = 'https://msg-img.xhscdn.com/a.jpg',
  mp4 = 'https://msg-video.xhscdn.com/a';
function setup(bili = false) {
  const handlers = {},
    calls = [],
    data = { link: jpg, videoLink: mp4, imageDataMap: { IM_ORG: { url: jpg + '?hd' } } };
  const row = {
    matches: () => true,
    dataset: { messageId: 'm1', contentType: '11' },
    querySelector: () => null,
    isConnected: true,
    addEventListener(t, fn) {
      this[t] = fn;
    },
    removeEventListener(t) {
      delete this[t];
    },
    dispatchEvent(e) {
      e.target = this;
      (handlers[e.type] || this[e.type])(e);
    },
  };
  const msg = { messageId: 'm1', chatId: 'c1', contentType: 11, getParsedContent: () => data };
  const conv = { kind: 'c2c', id: 'c1', name: '测试' };
  const input = {
    props: { conv, disabled: false },
    exposed: { getState: () => null, setQuote: (m) => calls.push(m), focus() {} },
  };
  const win = {
    props: { myUid: 'self', conv, messages: [msg] },
    refs: { inputBarRef: { $: input } },
    vnode: { el: { isConnected: true, contains: (el) => el === row } },
  };
  const submit = async (params) => {
    calls.push(['submit', params]);
    return { hintText: undefined };
  };
  const store = {
    activeConvId: { value: conv.id },
    activeConv: { value: conv },
    sendVideoWithLink: submit,
  };
  const upload = async (f) => {
    calls.push(['upload', f]);
    return { link: jpg, assetLength: 21 };
  };
  const im = {
    type: { __name: 'IMView' },
    vnode: { el: { isConnected: true } },
    props: {
      currentUserId: 'self',
      uploadImage: upload,
      uploadVideo: async () => ({
        link: mp4,
        coverLink: jpg,
        width: 320,
        height: 240,
        duration: 600,
        assetLength: 1024,
      }),
    },
    refs: { chatWindowRef: { $: win } },
    exposed: { store, sendImage: submit },
  };
  const location = bili
    ? {
        hostname: 'message.bilibili.com',
        hash: '#/whisper/mid1234',
        pathname: '/',
        origin: 'https://message.bilibili.com',
      }
    : {
        hostname: 'www.xiaohongshu.com',
        pathname: '/chat/c1',
        origin: 'https://www.xiaohongshu.com',
      };
  const doc = {
    body: {},
    addEventListener(t, fn) {
      handlers[t] = fn;
    },
    querySelector(s) {
      if (s === '#app') return { _vnode: { children: [{ component: im }] } };
      if (s.includes('actions')) return { querySelector: () => true };
      return { isContentEditable: true };
    },
  };
  const env = {
    location,
    URL,
    document: doc,
    CustomEvent: class {
      constructor(type, opts) {
        Object.assign(this, opts, { type });
      }
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    AbortSignal,
    Blob,
    Uint8Array,
    fetch() {
      throw Error('network disabled');
    },
    window: {},
    cancelAnimationFrame() {},
    setTimeout,
    clearTimeout,
  };
  const controller = new AbortController();
  env.signal = controller.signal;
  env.Event = Event;
  doc.dispatchEvent = () => {};
  vm.createContext(env);
  // 在 VM 内暴露闭包中的函数，发行代码不留测试入口。
  const page = source('page.js')
    .replace(
      'function startPage(signal) {',
      'function startPage(signal) { window.page={context,sendOne,checkRecipient,validateBili,biliFileInput};',
    )
    .replace('let session;', 'let session; startPage(signal);');
  vm.runInContext(page, env);
  const media = source('media.js').replace(
    'const saved = new WeakMap();',
    'window.media = {resolve, read}; return;',
  );
  vm.runInContext(media + '\nstartMedia(signal);', env);
  const snap = bili ? null : env.window.page.context();
  const item = {
    type: 'image',
    file: { size: 21 },
    preview: { naturalWidth: 160, naturalHeight: 80 },
  };
  return {
    env,
    controller,
    im,
    win,
    input,
    store,
    location,
    msg,
    data,
    row,
    calls,
    snap,
    item,
    ...env.window.page,
    ...env.window.media,
  };
}
test('扩展只匹配指定站点，不申请读取剪贴板或 Cookie', () => {
  const m = JSON.parse(source('manifest.json'));
  assert.equal(m.name, '网页消息助手');
  for (const c of m.content_scripts)
    assert.deepEqual(c.matches, [
      'https://www.xiaohongshu.com/*',
      'https://message.bilibili.com/*',
    ]);
  assert.deepEqual(m.permissions, ['downloads', 'clipboardWrite', 'storage']);
  const id = createHash('sha256')
    .update(Buffer.from(m.key, 'base64'))
    .digest('hex')
    .slice(0, 32)
    .replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
  assert.equal(id, 'njgdldpflkmfjbjljohenkgcapflalko');
});
test('视频取播放地址，引用交给原生输入框，不发送', () => {
  const t = setup();
  assert.equal(t.resolve(t.row).url, mp4);
  assert.equal(t.resolve(t.row, true).quote, true);
  assert.deepEqual(t.calls, [t.msg]);
});
test('小红书使用当前会话的昵称，群聊使用群名', () => {
  const t = setup();
  assert.equal(t.resolve(t.row).username, '测试');
  t.win.props.conv.kind = 'group';
  t.win.props.conv.name = '设计讨论群';
  t.msg.isGroupChat = true;
  t.msg.groupId = t.win.props.conv.id;
  assert.equal(t.resolve(t.row).username, '设计讨论群');
});

test('图片先取 IM_ORG，再用网页实际展示版本', async () => {
  const t = setup();
  t.msg.contentType = 2;
  t.row.dataset.contentType = '2';
  const requests = [];
  t.env.fetch = async (url, opts) => {
    assert.equal(opts.credentials, 'omit');
    requests.push(url);
    return url === jpg
      ? new Response(new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]))
      : new Response('', { status: 403 });
  };
  assert.equal((await t.read(t.resolve(t.row))).ext, 'jpg');
  assert.deepEqual(requests, [jpg + '?hd', jpg]);
});
test('不会把视频封面或 HTML 错误页保存成 MP4', async () => {
  const t = setup();
  for (const body of [
    new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]),
    '<html>not allowed</html>',
  ]) {
    t.env.fetch = async () => new Response(body);
    await assert.rejects(t.read(t.resolve(t.row)), /视频/);
  }
  t.env.fetch = async () => new Response('0000ftypisom0000');
  assert.equal((await t.read(t.resolve(t.row))).ext, 'mp4');
});
test('视频没有播放地址时拒绝使用封面', () => {
  const t = setup();
  t.data.videoLink = '';
  assert.throws(() => t.resolve(t.row), /失效/);
});
test('拒绝外部主机、域名后缀伪装、HTTP 和非标准端口', () => {
  const t = setup();
  for (const url of [
    'https://elsewhere.invalid/a',
    'https://msg-video.xhscdn.com.example.com/a',
    'http://msg-video.xhscdn.com/a',
    'https://msg-video.xhscdn.com:9999/a',
    'javascript:noop()',
  ]) {
    t.data.videoLink = url;
    assert.throws(() => t.resolve(t.row), /来源/);
  }
});
test('当前行不是这个会话的消息，拒绝操作', () => {
  const t = setup();
  t.msg.chatId = 'elsewhere';
  assert.throws(() => t.resolve(t.row), /失效/);
});
test('提交图片使用实际像素和文件大小', async () => {
  const t = setup();
  await t.sendOne(t.snap, t.item);
  assert.equal(t.calls.length, 2);
  assert.equal(t.calls[1][1].size.width, 160);
  assert.equal(t.calls[1][1].assetLength, 21);
});
test('视频提交区分封面、视频、时长和尺寸', async () => {
  const t = setup();
  await t.sendOne(t.snap, { type: 'video', file: {} });
  const args = t.calls[0][1];
  assert.equal(args.link, jpg);
  assert.equal(args.videoLink, mp4);
  assert.equal(args.duration, 600);
  assert.equal(args.size.height, 240);
});
for (const [name, change] of Object.entries({
  禁用输入栏: (t) => (t.input.props.disabled = true),
  切换登录账号: (t) => (t.im.props.currentUserId = 'other'),
  切换会话: (t) => (t.store.activeConvId.value = 'c2'),
  离开私信页面: (t) => (t.location.pathname = '/explore'),
  原生发送组件缺失: (t) => (t.im.exposed.sendImage = null),
  正在引用文字: (t) => (t.input.exposed.getState = () => ({ quoteMessage: {} })),
}))
  test(name + '时不上传', async () => {
    const t = setup();
    change(t);
    await assert.rejects(t.sendOne(t.snap, t.item));
    assert.equal(t.calls.length, 0);
  });
test('上传期间切换会话，禁止提交给新会话', async () => {
  const t = setup();
  t.im.props.uploadImage = async () => {
    t.store.activeConvId.value = 'c2';
    return { link: jpg };
  };
  await assert.rejects(t.sendOne(t.snap, t.item), /会话/);
  assert.equal(t.calls.length, 0);
});
test('上传期间切换到同名会话，视频也不会提交', async () => {
  const t = setup();
  t.im.props.uploadVideo = async () => {
    t.location.pathname = '/chat/c2';
    t.win.props.conv.id = 'c2';
    t.store.activeConvId.value = 'c2';
    return { link: mp4, coverLink: jpg };
  };
  await assert.rejects(t.sendOne(t.snap, { type: 'video', file: {} }), /会话/);
  assert.equal(t.calls.length, 0);
});
test('平台拒绝时保留失败状态，不自行重发', async () => {
  const t = setup();
  let n = 0;
  t.im.exposed.sendImage = async () => {
    n++;
    return { hintText: '拒绝发送' };
  };
  await assert.rejects(t.sendOne(t.snap, t.item), /拒绝发送/);
  assert.equal(n, 1);
});
test('不把空响应当作成功', async () => {
  const t = setup();
  t.im.exposed.sendImage = async () => ({});
  await assert.rejects(t.sendOne(t.snap, t.item), /未确认/);
});

test('上传超时后即便稍后拿到文件地址也不提交', async () => {
  const t = setup();
  let finish;
  t.env.setTimeout = (fn) => setTimeout(fn, 1);
  t.im.props.uploadImage = () => new Promise((resolve) => (finish = resolve));
  await assert.rejects(t.sendOne(t.snap, t.item), /上传超时/);
  finish({ link: jpg });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(t.calls.length, 0);
});
test('收到提交超时后不会重试', async () => {
  const t = setup();
  let n = 0;
  t.env.setTimeout = (fn) => setTimeout(fn, 1);
  t.im.exposed.sendImage = () => {
    n++;
    return new Promise(() => {});
  };
  await assert.rejects(t.sendOne(t.snap, t.item), /提交后未收到结果/);
  assert.equal(n, 1);
});
test('B 站图片优先读取大图并保留参数', () => {
  const t = setup(true);
  const src = 'https://message.biliimg.com/bfs/im_new/test.jpg@138w_300h_1c.webp?x=1';
  t.row.querySelector = () => ({ currentSrc: src });
  const data = t.resolve(t.row);
  assert.equal(data.preferred, 'https://message.biliimg.com/bfs/im_new/test.jpg?x=1');
  assert.equal(data.url, src);
  assert.equal(data.video, false);
});
test('B 站只处理本平台消息图片，不处理头像和站外地址', () => {
  const t = setup(true);
  for (const src of [
    'https://message.biliimg.com/bfs/face/x.jpg',
    'https://message.biliimg.com.other.org/bfs/im_new/x.jpg',
    'https://example.org/bfs/im/x.png',
    'https://user@message.biliimg.com/bfs/im/x.jpg',
    'http://message.biliimg.com/bfs/im_new/x.png',
  ]) {
    t.row.querySelector = () => ({ src });
    assert.throws(() => t.resolve(t.row), /来源/);
  }
});
test('B 站遵守 PNG、JPEG、GIF 的大小限制，避免丢弃多图', () => {
  const t = setup(true),
    check = (type, size) => t.validateBili([{ type, size }]);
  assert.equal(check('image/png', 20 * 1048576), undefined);
  assert.equal(check('image/jpeg', 4), undefined);
  assert.equal(check('image/gif', 1048576), undefined);
  assert.match(check('image/png', 20 * 1048576 + 1), /20 MB/);
  assert.match(check('image/gif', 1048577), /1 MB/);
  assert.match(check('video/mp4', 12), /PNG/);
  assert.match(t.validateBili([{}, {}]), /一张/);
});
test('B 站切换会话、账号或禁用控件后不打开选择器', () => {
  const t = setup(true);
  const button = { matches: () => false };
  const win = {
    querySelector: (s) =>
      s.includes('ContactName')
        ? { textContent: '测试' }
        : s.includes('brt-editor')
          ? { isContentEditable: true }
          : { closest: () => button },
  };
  const active = { dataset: { id: 'contact_1234' } },
    user = { href: 'https://space.bilibili.com/1' };
  t.env.document.querySelector = (s) =>
    s.includes('ChatWindow') ? win : s.includes('SessionItem') ? active : user;
  const snap = t.context();
  assert.equal(snap.conv.id, '1234');
  t.location.hash = '#/whisper/mid1235';
  assert.throws(() => t.checkRecipient(snap, 'image'));
  active.dataset.id = 'contact_1235';
  assert.throws(() => t.checkRecipient(snap, 'image'));
  t.location.hash = '#/whisper/mid1234';
  active.dataset.id = 'contact_1234';
  user.href = 'https://space.bilibili.com/2';
  assert.throws(() => t.checkRecipient(snap, 'image'));
  user.href = 'https://space.bilibili.com/1';
  button.matches = () => true;
  assert.throws(() => t.checkRecipient(snap, 'image'));
});
test('B 站按钮生成的临时文件框可以接收图片，原选择文件方法立即恢复', () => {
  const t = setup(true),
    doc = t.env.document;
  let suppressed = false;
  const el = {
    accept: 'image/png,image/jpeg',
    type: 'file',
    addEventListener(name, fn) {
      this.fn = fn;
    },
  };
  const original = (doc.createElement = () => el);
  assert.equal(
    t.biliFileInput({
      click() {
        doc.createElement('input').fn({
          preventDefault() {
            suppressed = true;
          },
        });
      },
    }),
    el,
  );
  assert.equal(doc.createElement, original);
  assert.equal(suppressed, true);
  assert.throws(() =>
    t.biliFileInput({
      click() {
        throw Error('未找到');
      },
    }),
  );
  assert.equal(doc.createElement, original);
});
test('B 站只操作本站下载，关闭时拒绝操作', async () => {
  let handler;
  const chrome = {
    storage: { local: { get: async () => ({}) } },
    runtime: { id: 'helper', onMessage: { addListener: (fn) => (handler = fn) } },
    downloads: {
      search: async ({ id }) => [
        {
          id,
          byExtensionId: id === 3 ? 'other' : 'helper',
          url:
            'blob:https://' + (id === 1 ? 'www.xiaohongshu.com' : 'message.bilibili.com') + '/test',
          state: 'complete',
          exists: true,
          filename:
            '/local/' +
            (id === 1 ? '小红书私信/XHS-' : 'B站私信/BILI-') +
            '20261213-173000-aa11bb22.png',
        },
      ],
    },
  };
  vm.runInNewContext(source('settings.js') + '\n' + source('worker.js'), {
    chrome,
    importScripts() {},
  });
  const call = (action, id) =>
    new Promise((done) =>
      handler(
        { action, id },
        { id: 'helper', tab: {}, origin: 'https://message.bilibili.com', frameId: 0 },
        done,
      ),
    );
  assert.equal((await call('check', 1)).missing, true);
  assert.equal((await call('check', 2)).id, 2);
  assert.equal((await call('check', 3)).missing, true);
  assert.match((await call('file', 2)).error, /不支持/);
  chrome.storage.local.get = async () => ({ bilibili: false });
  assert.match((await call('check', 2)).error, /关闭/);
});

test('上传过程中关闭，旧任务不能继续提交', async () => {
  const t = setup();
  t.im.props.uploadImage = async () => {
    t.controller.abort();
    return { link: jpg };
  };
  await assert.rejects(t.sendOne(t.snap, t.item), /暂停/);
  assert.equal(t.calls.length, 0);
});
