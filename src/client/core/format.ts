/**
 * 格式化与文案小工具：类名拼接、字节/时间显示、label 解析。
 */
export function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}
export function resolveLabel(option, t, locale) {
  const label = option?.label;
  if (typeof label === 'function') {
    try {
      const value = label();
      return String(value ?? option.id);
    } catch {
      return String(option.id);
    }
  }
  if (typeof label === 'string') return label;
  if (label && typeof label === 'object') {
    const short = String(locale || '').split('-')[0];
    return String(label[locale] ?? label[short] ?? label.en ?? option.id);
  }
  return String(option?.id ?? '');
}
export function cssAttr(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}
export function fmtBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
export function fmtStamp(value) {
  const time = Number(value) || 0;
  if (!time) return '';
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function fmtWhen(value) {
  const time = Number(value) || 0;
  if (!time) return '';
  const diff = Date.now() - time;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return '<1m';
  if (diff < hour) return `${Math.floor(diff / minute)}m`;
  if (diff < day) return `${Math.floor(diff / hour)}h`;
  if (diff < 30 * day) return `${Math.floor(diff / day)}d`;
  return new Date(time).toLocaleDateString();
}
