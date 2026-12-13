/**
 * 兼容转发壳：真实入口是 src/host/index.ts，构建产物为 dist/index.js。
 *
 * 保留这个文件是为了两件事仍然成立：
 * - `npm run check` 里的 `node --check index.js`
 * - 旧测试里的 `import '../index.js'`（迁移期测试已直接指向 dist）
 *
 * 注意：本文件本身不再被 tsc 收录，改动请改 src/host/index.ts。
 */
export * from './dist/index.js';
