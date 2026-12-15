/**
 * 客户端样式入口。
 *
 * 整份 CSS 以 esbuild 的 text loader 载入成字符串，由 apply 阶段一次性注入 <style>，
 * 避免依赖宿主样式表的加载顺序。样式文件按视图分区后在这里按序拼接。
 */
import css from './index.css';

/** 整份客户端样式，由 apply 阶段一次性注入 style 标签。 */
export const CSS = css;
