// 在网站自己的页面环境中运行，不读取 Cookie，不调用私信 HTTP 接口。
(() => {
  'use strict';
  let session;
  document.addEventListener('better-webim:state', ({ detail }) => {
    if (detail === true && !session) {
      session = new AbortController();
      startPage(session.signal);
    } else if (detail === false && session) {
      session.abort();
      session = undefined;
    }
  });
  document.dispatchEvent(new Event('better-webim:ready'));

  // 每次启用创建独立的会话。旧的上传任务即使在重新启用后返回，也不能继续提交。
  function startPage(signal) {
    const bili = location.hostname === 'message.bilibili.com';
    const mid = () => location.hash.match(/^#\/whisper\/mid(\d+)\/?(?:\?.*)?$/)?.[1];
    const chat = () => (bili ? !!mid() : /^\/chat\/[^/]+\/?$/.test(location.pathname));
    const one = (s) => document.querySelector(s);
    const actionBox = '.xhs-im-chat-window .xhs-im-input-bar-actions';
    const editor = bili ? '.msb-textarea .brt-editor' : '.xhs-im-input-bar-editor';
    const accept = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'image/bmp',
      'video/mp4',
      'video/quicktime',
      'video/webm',
    ];
    let view, currentDialog;
    // B 站仅通过站点的选图控件提交单张图片。
    function biliContext() {
      const id = mid(),
        win = one('[class*="_ChatWindow_"]');
      const active = one('[class*="_SessionItemIsActive_"][data-id]');
      const name = win?.querySelector('[class*="_ContactName_"]')?.textContent.trim();
      const user = one('a.header-entry-avatar')?.href;
      const button = win
        ?.querySelector('[class*="_MessageSendBox__Toolbar_"] .sic-BDC-image_line')
        ?.closest('[class*="_MessageSendBox__ToolBtn_"]');
      if (
        !id ||
        !name ||
        !user ||
        active?.dataset.id !== 'contact_' + id ||
        !win.querySelector(editor)?.isContentEditable ||
        !button ||
        button.matches('[class*="_IsDisabled_"],[aria-disabled=true],:disabled')
      )
        return;
      return { win, button, conv: { id, name }, key: JSON.stringify([user, id, name]) };
    }
    // B 站按钮同步创建一次性文件框。只在这一次 click 内接住它，立即恢复网页的创建方法。
    function biliFileInput(button) {
      const descriptor = Object.getOwnPropertyDescriptor(document, 'createElement');
      const create = document.createElement;
      let picker;
      document.createElement = function (tag, ...args) {
        const el = create.call(this, tag, ...args);
        if (tag === 'input')
          el.addEventListener(
            'click',
            (e) => {
              if (el.type !== 'file' || !el.accept.includes('image/')) return;
              e.preventDefault();
              picker = el;
            },
            { once: true },
          );
        return el;
      };
      try {
        button.click();
      } finally {
        if (descriptor) Object.defineProperty(document, 'createElement', descriptor);
        else delete document.createElement;
      }
      if (!picker) throw Error('未找到 B 站选图控件，请使用原有图片按钮');
      return picker;
    }
    async function sendBili(snapshot, file) {
      const { button, win } = checkRecipient(snapshot, 'image');
      const picker = biliFileInput(button);
      const transfer = new DataTransfer();
      transfer.items.add(file);
      picker.files = transfer.files;
      if (picker.files.length !== 1) throw Error('B 站未接收到图片');
      const pics = () => [
        ...win.querySelectorAll(
          '[data-content-type="picture"][data-msg-key] [class*="_MsgPictureIsMe_"]',
        ),
      ];
      const previous = new Set(pics().map((p) => p.closest('[data-msg-key]').dataset.msgKey));
      // 原生选择器会自动上传并提交，保持预览弹窗直到出现新的己方图片气泡。
      const keepChat = (e) => {
        if (e.cancelable && e.hashChange && new URL(e.destination.url).hash !== location.hash)
          e.preventDefault();
      };
      window.navigation?.addEventListener('navigate', keepChat, { signal });
      try {
        checkRecipient(snapshot, 'image');
        picker.dispatchEvent(new Event('change', { bubbles: true }));
        const until = Date.now() + 60000;
        do {
          if (signal.aborted || biliContext()?.key !== snapshot.key)
            throw Error('会话已变化，请检查原会话的发送状态');
          const pic = pics().find((p) => {
            const key = p.closest('[data-msg-key]').dataset.msgKey;
            return key && !previous.has(key);
          });
          const row = pic?.closest('[class*="_Msg__Main_"]');
          if (row?.querySelector('[class*="_Msg__Error_"]')) throw Error('B 站提示图片发送失败');
          if (row && !row.querySelector('[class*="_Msg__Status_"]')) return;
          await new Promise((resolve) => setTimeout(resolve, 200));
        } while (Date.now() < until);
        throw Error('未看到 B 站发图结果，请检查会话');
      } finally {
        window.navigation?.removeEventListener('navigate', keepChat);
      }
    }
    // 小红书依赖站点提供的 Vue 组件和上传能力。
    function findView() {
      if (view?.vnode.el?.isConnected && !view.isUnmounted) return view;
      const stack = [one('#app')?._vnode],
        seen = new Set();
      while (stack.length && seen.size < 30000) {
        const node = stack.pop();
        if (!node || typeof node !== 'object' || seen.has(node)) continue;
        seen.add(node);
        const c = node.component;
        if (c && (c.type.__name || c.type.name) === 'IMView' && c.vnode.el?.isConnected)
          return (view = c);
        if (c) stack.push(c.subTree);
        if (node.suspense) stack.push(node.suspense.activeBranch);
        if (Array.isArray(node.children)) stack.push(...node.children);
      }
    }
    function context() {
      if (signal.aborted || !chat()) return;
      if (bili) return biliContext();
      const im = findView(),
        win = im?.refs.chatWindowRef?.$,
        input = win?.refs.inputBarRef?.$;
      const store = im?.exposed?.store,
        conv = win?.props.conv,
        uid = im?.props.currentUserId;
      if (
        !conv?.id ||
        !uid ||
        !['c2c', 'group'].includes(conv.kind) ||
        !win.vnode.el?.isConnected ||
        conv.id !== location.pathname.split('/')[2] ||
        store?.activeConvId?.value !== conv.id ||
        store.activeConv?.value?.id !== conv.id ||
        win.props.myUid !== uid
      )
        return;
      return { im, win, input, store, conv, key: JSON.stringify([uid, conv.kind, conv.id]) };
    }
    // 只回应当前气泡的同步读取。复制与下载由隔离环境的真实点击启动。
    document.addEventListener(
      'xhs-pick-read',
      (e) => {
        if (bili || !chat() || !e.target.matches?.('.xhs-im-msg-list .chat-item[data-message-id]'))
          return;
        const ctx = context(),
          row = e.target;
        if (!ctx || !ctx.win.vnode.el.contains(row)) return;
        const msg = ctx.win.props.messages.find(
          (m) => String(m.messageId || m.uuid) === row.dataset.messageId,
        );
        if (
          !msg ||
          ![2, 11].includes(msg.contentType) ||
          (msg.isGroupChat ? msg.groupId : msg.chatId) !== ctx.conv.id
        )
          return;
        const quote = e.detail === 'quote';
        if (quote) {
          if (!ctx.input?.exposed?.setQuote || ctx.input.props.disabled) return;
          ctx.input.exposed.setQuote(msg);
          ctx.input.exposed.focus();
        }
        const data = msg.getParsedContent(),
          video = msg.contentType === 11;
        row.dispatchEvent(
          new CustomEvent('xhs-pick-result', {
            detail: JSON.stringify({
              video,
              quote,
              username: ctx.conv.name,
              url: video ? data.videoLink : data.link,
              preferred: video ? data.originalVideoLink : data.imageDataMap?.IM_ORG?.url,
            }),
          }),
        );
      },
      { signal },
    );

    function element(tag, text, cls) {
      const el = document.createElement(tag);
      if (text) el.textContent = text;
      if (cls) el.className = cls;
      if (tag === 'button') el.type = 'button';
      return el;
    }
    let noticeBox;
    function notice(message) {
      if (signal.aborted) return;
      noticeBox?.remove();
      const box = element('div', message);
      box.setAttribute('role', 'status');
      box.style.cssText =
        'position:fixed;z-index:2147483647;bottom:100px;left:50%;transform:translateX(-50%);background:#202124;color:white;max-width:80vw;font:14px/1.55 system-ui;padding:12px 18px;border-radius:14px;box-shadow:0 6px 26px #0002;pointer-events:none';
      noticeBox = box;
      document.body.append(box);
      setTimeout(() => box.remove(), 4200);
    }
    function checkRecipient(snapshot, type) {
      if (signal.aborted) throw Error('本站增强已暂停');
      const c = context();
      if (bili) {
        if (!c || c.key !== snapshot.key || c.win !== snapshot.win || c.button !== snapshot.button)
          throw Error('当前 B 站会话已变化，请重新粘贴');
        return c;
      }
      if (
        !c ||
        c.key !== snapshot.key ||
        c.im !== snapshot.im ||
        c.input?.props.conv?.id !== c.conv.id ||
        c.input.props.disabled ||
        !one(actionBox) ||
        !one(editor)?.isContentEditable
      ) {
        throw Error('当前会话已变化或不可用，请重新选择文件');
      }
      const canSend =
        type === 'video'
          ? typeof c.im.props.uploadVideo === 'function' &&
            typeof c.store.sendVideoWithLink === 'function'
          : typeof c.im.props.uploadImage === 'function' &&
            typeof c.im.exposed.sendImage === 'function';
      if (!canSend) throw Error('网页版未提供这项发送能力，请使用官方 App');
      if (c.input.exposed.getState?.()?.quoteMessage)
        throw Error('媒体不能附带引用，请先处理输入框里的引用');
      return c;
    }
    async function bounded(task, ms, reason) {
      let timer;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error(reason)), ms);
      });
      try {
        return await Promise.race([task, timeout]);
      } finally {
        clearTimeout(timer);
      }
    }
    async function sendOne(snapshot, item) {
      const { file, type, preview } = item;
      if (bili) return sendBili(snapshot, file);
      const start = checkRecipient(snapshot, type);
      const video = type === 'video';
      // 上传不等于发出。上传完成后重新校验账号和收件人，校验与提交之间没有 await。
      const media = await bounded(
        video ? start.im.props.uploadVideo(file) : start.im.props.uploadImage(file),
        300000,
        '上传超时，未提交此消息',
      );
      try {
        if (!media?.link || (video && !media.coverLink)) throw Error('网页未返回完整的媒体信息');
        const c = checkRecipient(snapshot, type);
        const result = await bounded(
          video
            ? c.store.sendVideoWithLink({
                uuid: '',
                link: media.coverLink,
                videoLink: media.link,
                videoSize: media.assetLength,
                size: { width: media.width, height: media.height },
                duration: media.duration,
                imageFileId: media.coverFileId,
              })
            : c.im.exposed.sendImage({
                link: media.link,
                assetLength: media.assetLength,
                size: { width: preview.naturalWidth, height: preview.naturalHeight },
              }),
          60000,
          '提交后未收到结果，请查看当前会话',
        );
        if (!result || result.hintText || !('hintText' in result))
          throw Error(result?.hintText || '未确认发送结果，请检查会话');
        if (context()?.key === snapshot.key) c.win.exposed?.scrollToBottom?.(true);
      } finally {
        if (media?.coverPreviewUrl?.startsWith('blob:')) URL.revokeObjectURL(media.coverPreviewUrl);
      }
    }
    function validateBili(files) {
      if (files.length !== 1) return 'B 站一次只能发一张图片';
      const { type, size } = files[0];
      if (!size || !['image/png', 'image/jpeg', 'image/gif'].includes(type))
        return 'B 站支持 PNG、JPG 和 GIF 图片';
      if (type === 'image/gif' && size > 1048576) return 'B 站的 GIF 不能超过 1 MB';
      if (size > 20 * 1048576) return 'B 站图片不能超过 20 MB';
    }
    function openPreview(files, recipient) {
      if (signal.aborted || !files.length || currentDialog) return;
      if (!recipient) return notice('暂时无法确认当前会话，请刷新后再试');
      if (bili) {
        const error = validateBili(files);
        if (error) return notice(error);
      }
      if (files.length > 9) return notice('一次最多选 9 个文件');
      for (const f of files) {
        const video = f.type.startsWith('video/'),
          limit = video ? 100 : bili ? 20 : 10;
        if (!accept.includes(f.type) || !f.size)
          return notice('请选择非空的 JPG、PNG、WebP、GIF、BMP、MP4、MOV 或 WebM 文件');
        if (f.size > limit * 1024 * 1024)
          return notice((video ? '视频' : '图片') + '不能超过 ' + limit + ' MB');
        try {
          checkRecipient(recipient, video ? 'video' : 'image');
        } catch (e) {
          return notice(e.message);
        }
      }
      const host = element('div'),
        root = host.attachShadow({ mode: 'closed' });
      const dialog = element('dialog'),
        title = element(
          'h2',
          '发送给 ' +
            (recipient.conv.kind === 'group' ? '群聊 · ' : '') +
            (recipient.conv.name ||
              one('.xhs-im-chat-window__header-name')?.textContent?.trim() ||
              recipient.conv.id),
        );
      const stage = element('div', '', 'stage'),
        meta = element('div', '', 'meta'),
        nav = element('div', '', 'nav'),
        foot = element('div', '', 'foot');
      const status = element('div', '预览仅在本机打开，点发送后才上传。', 'status');
      const cancel = element('button', '取消'),
        confirm = element('button', '发送', 'send');
      const style = element('style', previewStyles());
      dialog.setAttribute('aria-label', '确认发送媒体');
      status.setAttribute('role', 'status');
      cancel.autofocus = true;
      confirm.disabled = true;
      let busy = false,
        done = false;
      const items = files.map((file, i) => {
        const video = file.type.startsWith('video/'),
          preview = element(video ? 'video' : 'img'),
          tab = element('button', String(i + 1));
        const item = { file, preview, tab, type: video ? 'video' : 'image', ready: false };
        if (video) {
          preview.controls = true;
          preview.preload = 'metadata';
          preview.playsInline = true;
        } else preview.alt = '发送前预览';
        preview.addEventListener(video ? 'loadedmetadata' : 'load', () => {
          item.ready = !!(video
            ? preview.videoWidth && preview.videoHeight && Number.isFinite(preview.duration)
            : preview.naturalWidth && preview.naturalHeight);
          confirm.disabled = busy || done || !items.every((x) => x.ready);
          if (!item.ready) invalid();
        });
        function invalid() {
          item.ready = false;
          confirm.disabled = true;
          status.dataset.error = '';
          status.textContent = bili
            ? '无法预览这张图片，请重新复制 PNG 或 JPG。'
            : '第 ' + (i + 1) + ' 个文件无法预览，请改用 PNG 或 H.264 编码的 MP4。';
        }
        preview.addEventListener('error', invalid);
        item.url = URL.createObjectURL(file);
        preview.src = item.url;
        tab.addEventListener('click', () => select(i));
        stage.append(preview);
        if (files.length > 1) nav.append(tab);
        return item;
      });
      function select(index) {
        items.forEach(({ preview, tab, type }, i) => {
          if (type === 'video' && !preview.paused) preview.pause();
          preview.hidden = i !== index;
          tab.setAttribute('aria-pressed', String(i === index));
        });
        const file = items[index].file;
        meta.textContent =
          file.name +
          ' · ' +
          (file.size < 1048576
            ? Math.ceil(file.size / 1024) + ' KB'
            : (file.size / 1048576).toFixed(1) + ' MB');
      }
      function close() {
        if ((busy && !signal.aborted) || !host.isConnected) return;
        dialog.close();
        host.remove();
        for (const item of items) {
          if (item.type === 'video') item.preview.pause();
          URL.revokeObjectURL(item.url);
        }
        currentDialog = null;
      }
      select(0);
      confirm.textContent =
        items.length === 1
          ? items[0].type === 'video'
            ? '发送视频'
            : '发送图片'
          : '发送 ' + items.length + ' 个文件';
      cancel.onclick = close;
      dialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        close();
      });
      confirm.onclick = async (e) => {
        if (signal.aborted || !e.isTrusted || busy || done || !items.every((x) => x.ready)) return;
        busy = true;
        confirm.disabled = true;
        cancel.disabled = true;
        let sent = 0;
        try {
          for (const item of items) {
            select(sent);
            status.textContent =
              '正在提交 ' + (sent + 1) + ' / ' + items.length + '，请留在当前会话';
            await sendOne(recipient, item);
            sent++;
          }
          busy = false;
          close();
          notice('已提交 ' + sent + ' 条媒体消息，送达情况请看会话');
        } catch (err) {
          busy = false;
          done = true;
          cancel.disabled = false;
          cancel.textContent = '关闭';
          confirm.hidden = true;
          status.dataset.error = '';
          const reason = /^https?:|https?:\/\/|[a-z0-9_-]{32}/i.test(err?.message || '')
            ? '请检查网络及账号权限'
            : String(err?.message || '未确认发送结果').slice(0, 100);
          status.textContent =
            (sent ? '已提交 ' + sent + ' 条。' : '') +
            '已停止。' +
            reason +
            '。请先检查会话，避免重复发送。';
        }
      };
      currentDialog = { recipient, close };
      foot.append(cancel, confirm);
      dialog.append(title, stage, meta, nav, status, foot);
      root.append(style, dialog);
      document.body.append(host);
      dialog.showModal();
    }
    function choose() {
      if (signal.aborted || currentDialog) return;
      const recipient = context();
      if (!recipient) return notice('未识别当前会话，请刷新私信页');
      const input = element('input');
      input.type = 'file';
      input.multiple = true;
      input.accept = accept.join(',');
      input.onchange = () => openPreview(Array.from(input.files), recipient);
      input.click();
    }
    let pickerButton;
    function mount() {
      if (currentDialog && context()?.key !== currentDialog.recipient.key) currentDialog.close();
      if (!chat() || bili) {
        pickerButton?.remove();
        return;
      }
      const box = one(actionBox);
      if (!box || box.querySelector('[data-xhs-pick]')) return;
      const button = element('button');
      button.dataset.xhsPick = '';
      button.title = '发图片或视频 · 可粘贴或拖入';
      button.setAttribute('aria-label', '选择图片或视频');
      button.style.cssText =
        'display:flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;border:none;background:none;color:inherit;cursor:pointer;padding:1px;border-radius:8px;opacity:.8';
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('width', 24);
      svg.setAttribute('height', 24);
      const path = document.createElementNS(svg.namespaceURI, 'path');
      for (const [name, val] of Object.entries({
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 1.8,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
        d: 'M6 3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3V6q0-3 3-3Z M3.3 16l5-5 4.5 4.5 3.2-3.2 5 5 M16.5 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
      }))
        path.setAttribute(name, val);
      svg.append(path);
      button.append(svg);
      button.addEventListener('click', (e) => {
        if (e.isTrusted) choose();
      });
      button.addEventListener('mouseenter', () => (button.style.color = '#e7163d'));
      button.addEventListener('mouseleave', () => (button.style.color = 'inherit'));
      pickerButton = button;
      box.prepend(button);
    }
    document.addEventListener(
      'paste',
      (e) => {
        if (!chat() || !e.target.closest?.(editor) || !e.clipboardData?.files.length) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        openPreview(Array.from(e.clipboardData.files), context());
      },
      { capture: true, signal },
    );
    for (const type of ['dragover', 'drop'])
      document.addEventListener(
        type,
        (e) => {
          if (
            !chat() ||
            !e.target.closest?.(bili ? '[class*="_ChatWindow_"]' : '.xhs-im-chat-window') ||
            !e.dataTransfer?.types.includes('Files')
          )
            return;
          e.preventDefault();
          e.stopImmediatePropagation();
          if (type === 'drop') openPreview(Array.from(e.dataTransfer.files), context());
        },
        { capture: true, signal },
      );
    let ticking = false;
    function scheduleMount() {
      if (ticking || ((bili || !chat()) && !currentDialog && !pickerButton?.isConnected)) return;
      ticking = requestAnimationFrame(() => {
        ticking = false;
        mount();
      });
    }
    const observer = new MutationObserver(scheduleMount);
    observer.observe(document.body, { childList: true, subtree: true });
    window.navigation?.addEventListener('currententrychange', scheduleMount, { signal });
    signal.addEventListener(
      'abort',
      () => {
        observer.disconnect();
        cancelAnimationFrame(ticking);
        currentDialog?.close();
        pickerButton?.remove();
        noticeBox?.remove();
      },
      { once: true },
    );
    mount();

    function previewStyles() {
      return /* css */ `
        :host {
          all: initial;
          color-scheme: light dark;
        }
        dialog {
          color-scheme: light dark;
          border: 0;
          margin: auto;
          padding: 20px;
          box-sizing: border-box;
          border-radius: 22px;
          background: light-dark(#fff, #242427);
          color: light-dark(#18191b, #fafafa);
          font:
            14px/1.5 system-ui,
            sans-serif;
          width: min(490px, 92vw);
          max-height: 93vh;
          box-shadow: 0 26px 100px #0003;
        }
        dialog::backdrop {
          background: #10121877;
        }
        h2 {
          font-size: 17px;
          margin: 0 0 16px;
          overflow-wrap: anywhere;
        }
        .stage {
          background: light-dark(#f3f4f6, #151617);
          border-radius: 12px;
          overflow: hidden;
          display: grid;
          place-items: center;
          min-height: 100px;
        }
        .stage > * {
          object-fit: contain;
          max-width: 100%;
          max-height: min(43vh, 420px);
        }
        [hidden] {
          display: none !important;
        }
        .meta,
        .status {
          font-size: 13px;
          overflow-wrap: anywhere;
          margin: 10px 0;
          color: light-dark(#62656c, #d0d2d7);
        }
        .status[data-error] {
          color: light-dark(#ba203a, #ff8d9c);
        }
        .nav,
        .foot {
          display: flex;
          gap: 8px;
          align-items: center;
          flex-wrap: wrap;
        }
        .foot {
          justify-content: flex-end;
          margin-top: 16px;
        }
        button {
          appearance: none;
          font: inherit;
          border: 0;
          cursor: pointer;
          border-radius: 10px;
          color: inherit;
          background: light-dark(#f2f3f6, #44454a);
          padding: 8px 20px;
        }
        .nav button {
          padding: 4px 10px;
        }
        .send,
        [aria-pressed="true"] {
          background: #d61840;
          color: #fff;
        }
        button:disabled {
          opacity: 0.45;
          cursor: default;
        }
        button:hover:enabled {
          filter: brightness(0.93);
        }
      `;
    }
  }
})();
