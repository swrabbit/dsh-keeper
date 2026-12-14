/**
 * Keeper 面板的集中状态与 actions（骨架，P5 才落地内容）。
 *
 * 现状：面板状态仍分散在 client.js 的 MainPanel 里（40 多个 useState + 若干闭包内的
 * 命令函数）。P5 会把这些状态搬到这里，形成单一 store：面板外壳只读 store 与订阅变更，
 * 视图层通过 actions 改动，避免每个视图各自持有跨标签共享的状态。
 *
 * 本文件在 P3 阶段只占位，不导出任何实现——保留它可以让 `src/client/state/` 的目录
 * 结构在后续批次里稳定，不必等到 P5 才创建。
 */

export {};
