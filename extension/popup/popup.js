'use strict';
const byId = (id) => document.getElementById(id);
const form = document.querySelector('fieldset');
const switches = [...form.querySelectorAll('[role=switch]')];
const durations = byId('durations');
const resume = byId('resume');
const statusLine = byId('status');
const template = byId('template');
const naming = byId('naming');
let savedTemplate;

byId('version').textContent = 'v' + chrome.runtime.getManifest().version;

function render(prefs) {
  for (const input of switches) input.checked = prefs[input.id];
  const count = switches.filter((input) => input.checked).length;
  const paused = prefs.pausedUntil > Date.now();
  statusLine.dataset.mode = paused ? 'paused' : count ? 'on' : 'off';
  const time = new Date(prefs.pausedUntil).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  statusLine.textContent = paused
    ? '已暂停至 ' + time
    : count
      ? '已开启 ' + count + ' 个站点'
      : '全部已关闭';
  byId('pause-title').textContent = paused ? '到时按上方开关恢复' : '临时暂停全部';
  durations.hidden = paused;
  resume.hidden = !paused;
  for (const button of durations.children) button.disabled = !count;
  byId('auto').setAttribute('aria-pressed', String(!prefs.askBeforeSave));
  byId('ask').setAttribute('aria-pressed', String(prefs.askBeforeSave));
  const format = FileNames.error(prefs.filenameTemplate)
    ? WebIM.defaults.filenameTemplate
    : prefs.filenameTemplate;
  if (format !== savedTemplate) {
    savedTemplate = format;
    byId('example').textContent = example(format);
    template.value = format;
    updatePreview();
  }
  byId('error').hidden = true;
  form.disabled = false;
}

function failed() {
  form.disabled = true;
  byId('error').textContent = '设置读写失败，请重新打开插件。';
  byId('error').hidden = false;
}
function save(changes) {
  chrome.storage.local.set(changes).catch(failed);
}
for (const input of switches) {
  input.onchange = () => save({ [input.id]: input.checked });
}
for (const button of durations.children) {
  button.onclick = () => save({ pausedUntil: Date.now() + Number(button.dataset.minutes) * 60000 });
}
resume.onclick = () => save({ pausedUntil: 0 });
byId('auto').onclick = () => save({ askBeforeSave: false });
byId('ask').onclick = () => save({ askBeforeSave: true });

function example(format) {
  return FileNames.format(
    format,
    { username: '小林', platform: '小红书', ext: 'png' },
    new Date(2026, 11, 14, 19, 45),
  );
}

function updatePreview() {
  const error = FileNames.error(template.value);
  template.setAttribute('aria-invalid', String(!!error));
  byId('preview').textContent = error || '示例  ' + example(template.value);
  byId('apply').disabled = !!error || template.value.trim() === savedTemplate;
}

template.oninput = updatePreview;
for (const button of byId('tokens').children) {
  button.onclick = () => {
    template.setRangeText(
      '{' + button.textContent + '}',
      template.selectionStart,
      template.selectionEnd,
      'end',
    );
    template.focus();
    updatePreview();
  };
}
template.onkeydown = (event) => {
  if (event.key === 'Enter' && !event.isComposing) byId('apply').click();
};
byId('reset').onclick = () => {
  template.value = WebIM.defaults.filenameTemplate;
  updatePreview();
};
byId('apply').onclick = async () => {
  try {
    await chrome.storage.local.set({ filenameTemplate: template.value.trim() });
    naming.open = false;
  } catch {
    failed();
  }
};
WebIM.watch(render, failed);
