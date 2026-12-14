// 仅在扩展的隔离环境、弹窗和后台使用。分开写键，避免多个窗口互相覆盖。
const WebIM = (() => {
  const sites = new Map([
    ['https://www.xiaohongshu.com', 'xiaohongshu'],
    ['https://message.bilibili.com', 'bilibili'],
  ]);
  const defaults = {
    xiaohongshu: true,
    bilibili: true,
    pausedUntil: 0,
    askBeforeSave: false,
    filenameTemplate: '{用户名}_{日期}-{时间}',
  };

  function enabled(prefs, origin, now = Date.now()) {
    const key = sites.get(origin);
    return sites.has(origin) && prefs[key] !== false && !(prefs.pausedUntil > now);
  }

  // 后台标签页可能被冻结。回到页面时按绝对时间重算，避免延长暂停。
  function watch(render, onError) {
    let timer,
      revision = 0;
    async function refresh() {
      const current = ++revision;
      clearTimeout(timer);
      try {
        const prefs = await chrome.storage.local.get(defaults);
        if (current !== revision) return;
        const remaining = prefs.pausedUntil - Date.now();
        if (remaining > 0) timer = setTimeout(refresh, remaining);
        render(prefs);
      } catch (err) {
        if (current === revision) onError(err);
      }
    }
    chrome.storage.local.onChanged.addListener(refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    refresh();
  }
  return { sites, defaults, enabled, watch };
})();
