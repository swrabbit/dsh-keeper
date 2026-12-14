/**
 * 快捷键：按键数组转展示文案、键盘事件转绑定（含 macos/windows 差异）。
 */
export function formatShortcutKeys(keys) {
  if (!Array.isArray(keys) || keys.length === 0) return '';
  return keys.filter((key) => key !== '+').join(' + ');
}
export function shortcutBindingFromEvent(event, platform) {
  if (!event || typeof event.code !== 'string' || event.code === '') return null;
  if (/^(Control|Alt|Shift|Meta|OS)/.test(event.code)) return null;
  const modifiers = [];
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
  return { code: event.code, modifiers };
}
