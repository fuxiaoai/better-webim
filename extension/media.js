// 隔离环境只在用户点按钮时获取一条已显示的媒体。任何网页消息都不能启动下载。
function startMedia(signal) {
  'use strict';
  const bili = location.hostname === 'message.bilibili.com';
  const selector = bili ? '[class*="_MsgPicture_"]' : '.xhs-im-bubble__media-wrapper';
  const listSelector = bili ? '[class*="_MessageList_"]' : '.xhs-im-msg-list';
  const rowSelector = bili
    ? '[data-content-type="picture"][data-msg-key]'
    : '.chat-item[data-message-id]';
  const route = () => (bili ? location.hash : location.pathname);
  const chat = () =>
    bili
      ? /^#\/whisper\/mid\d+\/?(?:\?.*)?$/.test(location.hash)
      : /^\/chat\/[^/]+\/?$/.test(location.pathname);
  const messageId = (row) => (bili ? row.dataset.msgKey : row.dataset.messageId);
  const saved = new WeakMap();
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = toolbarStyles();
  const bar = document.createElement('div'),
    toast = document.createElement('div');
  bar.id = 'bar';
  bar.hidden = true;
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', '私信媒体');
  toast.id = 'toast';
  toast.hidden = true;
  toast.setAttribute('role', 'status');
  root.append(style, bar, toast);
  let active,
    leaveTimer,
    noticeTimer,
    busy = false;
  function button(text, title, fn) {
    const b = document.createElement('button');
    b.textContent = text;
    b.title = title;
    b.type = 'button';
    b.onclick = (e) => {
      if (e.isTrusted) fn();
    };
    return b;
  }
  function notice(text, file, sticky = false) {
    if (signal.aborted) return;
    if (!host.isConnected) document.body.append(host);
    clearTimeout(noticeTimer);
    const span = document.createElement('span');
    span.textContent = text;
    toast.replaceChildren(span);
    if (file) {
      toast.append(
        button('复制路径', '复制这个文件的完整本地路径', async () => {
          try {
            await navigator.clipboard.writeText(file.path);
            span.textContent = '已复制本地路径';
          } catch {
            span.textContent = '请切回当前页面，再点复制路径';
          }
        }),
        button('在文件夹中显示', '在保存位置定位文件', async () => {
          try {
            if ((await call({ action: 'show', id: file.id })).missing)
              span.textContent = '文件已移动或删除，请打开 Chrome 下载记录';
          } catch {
            span.textContent = '请从 Chrome 下载记录打开';
          }
        }),
      );
    }
    toast.append(button('×', '关闭', () => (toast.hidden = true)));
    toast.hidden = false;
    if (!sticky) noticeTimer = setTimeout(() => (toast.hidden = true), file ? 8000 : 3800);
  }
  async function call(req) {
    signal.throwIfAborted();
    const result = await chrome.runtime.sendMessage(req);
    signal.throwIfAborted();
    if (!result || result.error) throw Error(result?.error || '扩展已更新，请刷新私信页');
    return result;
  }
  function resolve(row, quote = false) {
    if (bili) {
      const image = row.querySelector('[class*="_MsgPicture_"] img');
      const src = image?.currentSrc || image?.src;
      if (!src || !URL.canParse(src)) throw Error('图片尚未加载完成');
      const u = new URL(src);
      if (
        u.protocol !== 'https:' ||
        u.username ||
        u.password ||
        u.port ||
        !/^(?:message\.biliimg|(?:message|i[0-2])\.hdslb)\.com$/i.test(u.hostname) ||
        !/^\/bfs\/(?:im_new|im)\//.test(u.pathname)
      )
        throw Error('未识别 B 站私信图片来源');
      // B 站给气泡的缩略图附加 @138w_300h_1c.webp 等尺寸参数。
      u.pathname = u.pathname.replace(/@[^/]*$/, '');
      return { video: false, url: src, preferred: u.href === src ? null : u.href };
    }
    let result;
    const receive = (e) => {
      result = JSON.parse(e.detail);
    };
    row.addEventListener('xhs-pick-result', receive, { once: true });
    try {
      row.dispatchEvent(
        new CustomEvent('xhs-pick-read', { bubbles: true, detail: quote ? 'quote' : 'media' }),
      );
    } finally {
      row.removeEventListener('xhs-pick-result', receive);
    }
    if (quote && result?.quote) return result;
    const video =
      !!row.querySelector('.xhs-im-bubble__video-cover') || row.dataset.contentType === '11';
    // 图片可用网页正在展示的资源作降级。视频绝不用封面。
    if (!result && !video && !quote)
      result = { video: false, url: row.querySelector('.xhs-im-bubble__image')?.currentSrc };
    if (quote || !result?.url || result.video !== video)
      throw Error('此消息还未加载完成或已失效，请刷新私信页');
    const allowed = (url) => {
      if (typeof url !== 'string' || !URL.canParse(url)) return false;
      const u = new URL(url);
      return (
        (u.protocol === 'blob:' && u.origin === location.origin) ||
        (u.protocol === 'https:' &&
          /^(?:msg-(?:video|img)|sns-video-[a-z0-9-]+|sns-img-[a-z0-9-]+)\.xhscdn\.com$/i.test(
            u.hostname,
          ) &&
          !u.username &&
          !u.password &&
          !u.port)
      );
    };
    if (!allowed(result.url)) throw Error('未识别这条消息的媒体来源，未下载');
    if (!allowed(result.preferred) || result.preferred === result.url) result.preferred = null;
    return result;
  }
  async function read(data) {
    if (data.preferred) {
      try {
        return await readURL(data.preferred, data.video);
      } catch {
        /* 部分历史消息只有网页预览版本可读。 */
      }
    }
    return readURL(data.url, data.video);
  }
  async function readURL(url, video) {
    let res;
    try {
      res = await fetch(url, {
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
      });
    } catch {
      throw Error('读取失败，请刷新私信页后再试');
    }
    if (res.status !== 200) throw Error('资源不可用（' + res.status + '），请刷新私信页');
    const blob = await res.blob();
    const h = new Uint8Array(await blob.slice(0, 16).arrayBuffer()),
      text = String.fromCharCode(...h);
    let ext;
    if (video) {
      if (text.slice(4, 8) === 'ftyp') ext = text.slice(8, 12) === 'qt  ' ? 'mov' : 'mp4';
      if (text.startsWith('\x1a\x45\xdf\xa3')) ext = 'webm';
    } else {
      if (text.startsWith('\xff\xd8\xff')) ext = 'jpg';
      if (text.startsWith('\x89PNG\r\n\x1a\n')) ext = 'png';
      if (text.startsWith('GIF8')) ext = 'gif';
      if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') ext = 'webp';
      if (text.startsWith('BM')) ext = 'bmp';
      if (['ftypavif', 'ftypavis'].includes(text.slice(4, 12))) ext = 'avif';
    }
    if (!ext || h.length < 12)
      throw Error('响应不是可用的' + (video ? '视频' : '图片') + '，已停止保存');
    return { blob, ext };
  }
  async function png(data) {
    const { blob } = await read(data);
    const bitmap = await createImageBitmap(blob);
    try {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      return await canvas.convertToBlob({ type: 'image/png' });
    } finally {
      bitmap.close();
    }
  }
  async function save(row, data, forSave) {
    // 先锁定点击时的会话，避免下载期间切换会话导致文件名串用。
    const header = bili
      ? row.closest('[class*="_ChatWindow_"]')?.querySelector('[class*="_ContactName_"]')
      : row.closest('.xhs-im-chat-window')?.querySelector('.xhs-im-chat-window__header-name');
    const username =
      (typeof data.username === 'string' && data.username.trim()) || header?.textContent.trim();
    const last = saved.get(row);
    if (last?.url === data.url && last.username === username) {
      const info = await call({ action: 'check', id: last.id, forSave, template: last.template });
      if (!info.missing) return info;
    }
    const { blob, ext } = await read(data),
      url = URL.createObjectURL(blob);
    try {
      const file = await call({ action: 'save', url, ext, username, bytes: blob.size });
      saved.set(row, { url: data.url, id: file.id, username, template: file.template });
      return file;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function act(target, action) {
    if (
      busy ||
      !chat() ||
      !target.row.isConnected ||
      target.route !== route() ||
      messageId(target.row) !== target.id
    )
      return hide();
    busy = true;
    const { row } = target;
    hide();
    try {
      const data = resolve(row, action === 'quote');
      if (action === 'quote') return;
      if (action === 'image') {
        const task = png(data);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': task })]);
        return notice('已复制图片，可直接粘贴');
      }
      notice('正在保存' + (data.video ? '视频' : '图片') + '…', null, true);
      const file = await save(row, data, action === 'save');
      if (action === 'save') return notice('已保存到本机', file);
      try {
        await navigator.clipboard.writeText(file.path);
        notice('已保存并复制本地路径', file);
      } catch {
        notice('已保存，点此复制本地路径', file);
      }
    } catch (err) {
      const msg = err?.message || '';
      notice(
        err?.name === 'NotAllowedError'
          ? '请切回当前窗口后重试复制，或直接保存'
          : /[\u4e00-\u9fa5]/.test(msg) && !msg.includes('://')
            ? msg.slice(0, 100)
            : '操作未完成，请刷新私信页后重试',
      );
    } finally {
      busy = false;
    }
  }
  function hide() {
    clearTimeout(leaveTimer);
    bar.hidden = true;
    active = null;
  }
  function later() {
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(hide, 220);
  }
  function position() {
    const item = active;
    if (!item || !chat() || item.route !== route() || !item.el.isConnected) return hide();
    const r = item.el.getBoundingClientRect(),
      list = item.row.closest(listSelector)?.getBoundingClientRect();
    if (!list || r.bottom <= list.top || r.top >= list.bottom || messageId(item.row) !== item.id)
      return hide();
    const w = bar.offsetWidth,
      h = bar.offsetHeight;
    const mine = bili
      ? item.el.matches('[class*="_MsgPictureIsMe_"]')
      : item.row.querySelector('.chat-item__bubble--me');
    let x = mine ? r.left - w - 6 : r.right + 6;
    let y = r.top + (r.height - h) / 2;
    if (x < list.left || x + w > list.right) {
      x = r.left + (r.width - w) / 2;
      y = r.top - h - 3;
      if (y < list.top) y = r.bottom + 3;
    }
    const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
    bar.style.left = clamp(x, 8, innerWidth - w - 8) + 'px';
    bar.style.top =
      clamp(y, Math.max(8, list.top), Math.min(innerHeight - 8, list.bottom) - h) + 'px';
  }
  function show(el) {
    clearTimeout(leaveTimer);
    const row = el.closest(listSelector + ' ' + rowSelector);
    if (
      !row ||
      busy ||
      active?.el === el ||
      !el.querySelector(bili ? 'img' : '.xhs-im-bubble__image,.xhs-im-bubble__video-cover')
    )
      return;
    const video = !!el.querySelector('.xhs-im-bubble__video-cover');
    const target = (active = { el, row, id: messageId(row), route: route() });
    if (!host.isConnected) document.body.append(host);
    const add = (label, title, op) => button(label, title, () => act(target, op));
    bar.replaceChildren();
    if (!video) bar.append(add('复制图片', '复制为 PNG，动图复制静态画面', 'image'));
    bar.append(
      add('保存', '按插件设置保存到电脑', 'save'),
      add('复制路径', '保存并复制文件在电脑上的位置', 'path'),
    );
    if (!bili) bar.append(add('引用', '在输入框中引用此消息，不会发出', 'quote'));
    bar.hidden = false;
    position();
  }
  document.addEventListener(
    'pointerover',
    (e) => {
      if (!chat()) return;
      const el = e.target.closest?.(selector);
      if (el) show(el);
      else if (e.target === host) clearTimeout(leaveTimer);
    },
    { capture: true, signal },
  );
  document.addEventListener(
    'pointerout',
    (e) => {
      if (active && (e.target === host || active.el.contains(e.target))) later();
    },
    { capture: true, signal },
  );
  bar.addEventListener('pointerenter', () => clearTimeout(leaveTimer));
  bar.addEventListener('pointerleave', later);
  // 视口尺寸变化或会话自动滚动时，保持菜单贴着原气泡，不响应无关区域的滚动。
  let frame;
  function follow(e) {
    if (!active || frame || (e.type === 'scroll' && !e.target.contains?.(active.el))) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (active) position();
    });
  }
  document.addEventListener('scroll', follow, { capture: true, signal });
  window.addEventListener('resize', follow, { signal });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        hide();
        toast.hidden = true;
      }
    },
    { capture: true, signal },
  );
  window.addEventListener('popstate', hide, { signal });
  window.navigation?.addEventListener(
    'currententrychange',
    () => {
      hide();
      toast.hidden = true;
    },
    { signal },
  );
  signal.addEventListener(
    'abort',
    () => {
      hide();
      clearTimeout(noticeTimer);
      cancelAnimationFrame(frame);
      host.remove();
    },
    { once: true },
  );
  function toolbarStyles() {
    return /* css */ `
      :host {
        all: initial;
        color-scheme: light dark;
      }
      * {
        box-sizing: border-box;
      }
      button {
        appearance: none;
        border: 0;
        background: none;
        font: inherit;
        color: inherit;
        cursor: pointer;
        white-space: nowrap;
        border-radius: 8px;
        padding: 7px 9px;
        line-height: 18px;
      }
      button:hover,
      button:focus-visible {
        background: light-dark(#f1f2f5, #45464a);
        color: light-dark(#ce1237, #ff94a8);
      }
      button:disabled {
        opacity: 0.5;
        cursor: wait;
      }
      #bar,
      #toast {
        position: fixed;
        z-index: 2147483646;
        display: flex;
        align-items: center;
        gap: 1px;
        font:
          13px/1.5 -apple-system,
          BlinkMacSystemFont,
          system-ui,
          sans-serif;
        border-radius: 13px;
        padding: 4px;
        background: light-dark(#fff, #292a2e);
        color: light-dark(#202124, #fbfbfb);
        box-shadow:
          0 4px 28px #0002,
          0 0 0 1px #80808022;
        max-width: calc(100vw - 16px);
        flex-wrap: wrap;
      }
      #bar[hidden],
      #toast[hidden] {
        display: none;
      }
      #bar button:first-child {
        font-weight: 600;
      }
      #toast {
        left: 50%;
        transform: translateX(-50%);
        bottom: 96px;
        max-width: min(620px, 94vw);
        background: #212327;
        color: white;
        gap: 6px;
        padding: 7px 10px 7px 16px;
        border-radius: 15px;
      }
      #toast button {
        color: white;
        background: #ffffff18;
      }
      #toast button:hover {
        background: #ffffff33;
      }
      #toast span {
        overflow-wrap: anywhere;
        flex: 1 1 auto;
      }
    `;
  }
}
