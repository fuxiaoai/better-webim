// 弹窗示例和下载共用同一套命名规则。目录与后缀由后台决定。
const FileNames = (() => {
  const fields = /\{(用户名|日期|时间|平台|类型)\}/g;
  const unsafe = /[\\/:*?"<>|\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g;

  function error(template) {
    if (typeof template !== 'string' || !template.replace(/[.\s]/g, '')) return '请输入文件名格式';
    if (template.length > 80) return '格式最多 80 个字符';
    if (template.match(unsafe)) return '请去掉斜杠、冒号等特殊字符';
    if (/[{}]/.test(template.replace(fields, ''))) return '请用下方按钮插入有效字段';
    if (/\.(jpg|jpeg|png|gif|bmp|webp|avif|mp4|mov|webm)$/i.test(template.trim()))
      return '后缀会自动添加，请删去格式里的后缀';
    return '';
  }

  function clean(text, max) {
    const value = text
      .normalize('NFC')
      .replace(unsafe, '_')
      .replace(/^[.\s]+/, '');
    return Array.from(value)
      .slice(0, max)
      .join('')
      .replace(/[.\s]+$/, '');
  }

  function format(template, { username, platform, ext }, now = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    const values = {
      用户名: clean(typeof username === 'string' ? username : '', 36) || '未知会话',
      日期: [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-'),
      时间: pad(now.getHours()) + pad(now.getMinutes()),
      平台: platform,
      类型: /^(mp4|mov|webm)$/.test(ext) ? '视频' : '图片',
    };
    if (error(template)) template = WebIM.defaults.filenameTemplate;
    let stem = clean(
      template.replace(fields, (_, key) => values[key]),
      60,
    );
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9]) *(\.|$)/i.test(stem)) stem = '_' + stem;
    return stem + '.' + ext;
  }
  return { format, error };
})();
