/**
 * React 句柄。
 *
 * 客户端被打成单文件 IIFE 后由宿主通过 `require('react')` 注入 React；这里存一份共享引用，
 * 各视图模块从本模块取用，避免每个文件各自持有副本。
 */
export let React: any = null;

/** 由入口在 load 时调用，注入宿主给的 React。 */
export function setReact(value: any): void {
  React = value;
}
