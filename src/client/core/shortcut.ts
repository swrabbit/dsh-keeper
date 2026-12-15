/**
 * 快捷键：按键数组转展示文案、键盘事件转绑定（含 macos/windows 差异）。
 */

/** 录制用到的键盘事件字段（React 合成事件与原生事件都满足这个形状）。 */
export interface ShortcutEventLike {
  code?: unknown;
  ctrlKey?: unknown;
  metaKey?: unknown;
  altKey?: unknown;
  shiftKey?: unknown;
}

/** 录制结果：宿主 `describeShortcut` 认识的那两种字段。 */
export interface ShortcutBinding {
  code: string;
  modifiers: string[];
}

/** 按键数组转展示文案：用 ` + ` 连接，占位符 `+` 本身不显示；空数组得空串。 */
export function formatShortcutKeys(keys: unknown): string {
  if (!Array.isArray(keys) || keys.length === 0) return '';
  return (keys as unknown[]).filter((key) => key !== '+').join(' + ');
}

/**
 * 键盘事件转绑定：修饰键按平台映射成 `primary`（macOS 用 ⌘、其他用 Ctrl）。
 * 只按修饰键、没有主键，或没按任何修饰键时返回 null。
 */
export function shortcutBindingFromEvent(
  event: ShortcutEventLike | null | undefined,
  platform: unknown,
): ShortcutBinding | null {
  if (!event || typeof event.code !== 'string' || event.code === '') return null;
  const code: string = event.code;
  if (/^(Control|Alt|Shift|Meta|OS)/.test(code)) return null;
  const modifiers: string[] = [];
  if (platform === 'macos') {
    if (event.metaKey) modifiers.push('primary');
    if (event.ctrlKey) modifiers.push('control');
  } else {
    if (event.ctrlKey) modifiers.push('primary');
    if (event.metaKey) modifiers.push('meta');
  }
  if (event.altKey) modifiers.push('alt');
  if (event.shiftKey) modifiers.push('shift');
  if (modifiers.length === 0) return null;
  return { code, modifiers };
}
