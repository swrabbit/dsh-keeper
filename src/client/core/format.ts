/**
 * 格式化与文案小工具：类名拼接、字节/时间显示、label 解析。
 */

/** 非对象一律回落空对象；客户端各处在拿不准宿主/桥接返回形状时统一用它收口。 */
export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

export function cx(...parts: unknown[]): string {
  return parts.filter(Boolean).join(' ');
}
export function resolveLabel(option: unknown, t: unknown, locale: unknown): string {
  const row = asRecord(option);
  const label = row.label;
  if (typeof label === 'function') {
    try {
      const value = (label as () => unknown)();
      return String(value ?? row.id);
    } catch {
      return String(row.id);
    }
  }
  if (typeof label === 'string') return label;
  if (label && typeof label === 'object') {
    const map = asRecord(label);
    // 键取值保持原写法：`label[locale]` 走的是属性键强制转换，undefined / null 也要照旧转成字面量键。
    const key = String(locale);
    const short = String(locale || '').split('-')[0];
    return String(map[key] ?? map[short] ?? map.en ?? row.id);
  }
  return String(row.id ?? '');
}
export function cssAttr(value: unknown): string {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}
/**
 * 工作区显示名：宿主给内置默认工作区的标题是 `default-workspace`，
 * 界面上统一换成本地化名称，避免同一个工作区在不同页面中文、英文各显示一套。
 */
export function workspaceName(t: (key: string) => string, title: unknown, fallback: unknown = ''): string {
  const value = typeof title === 'string' ? title.trim() : '';
  if (value === 'default-workspace') return t('defaultWorkspace');
  if (value) return value;
  const alt = typeof fallback === 'string' ? fallback.trim() : '';
  return alt === 'default-workspace' ? t('defaultWorkspace') : alt;
}
export function fmtBytes(bytes: unknown): string {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
export function fmtStamp(value: unknown): string {
  const time = Number(value) || 0;
  if (!time) return '';
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part: number): string => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function fmtWhen(value: unknown): string {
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
