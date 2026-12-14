// 网页只收到本站的有效状态，不能通过页面事件发起下载。
(() => {
  let session;
  function syncPage() {
    document.dispatchEvent(new CustomEvent('better-webim:state', { detail: !!session }));
  }
  function setEnabled(enabled) {
    if (enabled === !!session) return;
    if (enabled) {
      session = new AbortController();
      startMedia(session.signal);
    } else {
      session.abort();
      session = undefined;
    }
    syncPage();
  }
  document.addEventListener('better-webim:ready', syncPage);
  WebIM.watch(
    (prefs) => setEnabled(WebIM.enabled(prefs, location.origin)),
    () => setEnabled(false),
  );
})();
