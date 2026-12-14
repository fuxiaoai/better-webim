importScripts('settings.js', 'filename.js');

// 用户另存为时可以选任意目录。用扩展 ID 和原始 Blob 来源核对下载归属。
async function lookup(id, site) {
  if (!Number.isInteger(id)) return;
  const [item] = await chrome.downloads.search({ id });
  if (item?.byExtensionId === chrome.runtime.id && item.url?.startsWith('blob:' + site + '/'))
    return item;
}
async function waitForFile(id) {
  // 浏览器可能在监听器注册前就写完，所以每次先查本次任务的状态。
  const until = Date.now() + 120000;
  while (Date.now() < until) {
    const [item] = await chrome.downloads.search({ id });
    if (item?.error === 'USER_CANCELED') throw Error('已取消保存');
    if (!item || item.state === 'interrupted')
      throw Error('下载已取消或被浏览器拦截，请查看 Chrome 下载记录');
    if (item.state === 'complete') {
      if (item.fileSize === 0 || item.exists === false) throw Error('未找到完整文件');
      return item;
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw Error('还没确认保存完成，请先查看 Chrome 下载记录');
}
async function handle(req, site) {
  const prefs = await chrome.storage.local.get(WebIM.defaults);
  if (!WebIM.enabled(prefs, site)) throw Error('本站增强已关闭或暂停');
  const bili = site === 'https://message.bilibili.com';
  if (req.action === 'save') {
    if (
      !/^(jpg|png|webp|gif|bmp|avif)$/.test(req.ext) &&
      (bili || !/^(mp4|mov|webm)$/.test(req.ext))
    )
      throw Error('不支持这个文件类型');
    if (!req.url?.startsWith('blob:' + site + '/')) throw Error('不支持这个文件');
    const platform = bili ? 'B站' : '小红书';
    const name = FileNames.format(prefs.filenameTemplate, {
      username: req.username,
      platform,
      ext: req.ext,
    });
    const ask = prefs.askBeforeSave === true;
    let id;
    try {
      id = await chrome.downloads.download({
        url: req.url,
        filename: ask ? name : platform + '私信/' + name,
        saveAs: ask,
        conflictAction: 'uniquify',
      });
    } catch (err) {
      if (/cancel/i.test(err.message)) throw Error('已取消保存');
      throw Error('保存失败，请检查下载位置或浏览器设置');
    }
    const item = await waitForFile(id);
    if (item.fileSize > 0 && item.fileSize !== req.bytes) throw Error('文件大小不符，请重新下载');
    return { id, path: item.filename, template: ask ? null : prefs.filenameTemplate };
  }
  // 每次主动保存都尊重当前模式和模板，单纯复制路径则复用实际落盘的文件。
  if (
    req.action === 'check' &&
    req.forSave &&
    (prefs.askBeforeSave || req.template !== prefs.filenameTemplate)
  )
    return { missing: true };
  const item = await lookup(req.id, site);
  if (!item || item.state !== 'complete' || !item.exists) return { missing: true };
  if (req.action === 'show') {
    await chrome.downloads.show(req.id);
    return {};
  }
  if (req.action === 'check') return { id: item.id, path: item.filename };
  throw Error('不支持此操作');
}
chrome.runtime.onMessage.addListener((request, sender, reply) => {
  if (
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    !WebIM.sites.has(sender.origin) ||
    !sender.tab
  )
    return;
  handle(request, sender.origin).then(reply, (err) => reply({ error: err.message || '保存失败' }));
  return true;
});
