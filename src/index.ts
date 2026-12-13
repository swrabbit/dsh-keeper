/**
 * 包入口门面：真正的宿主实现在 src/host/。
 *
 * 单独留这一层，是为了让 package.json 的 `main` 与 `exports` 始终指向
 * `dist/index.js`（DSH 与旧测试都按这个路径找入口），而源码目录本身保持
 * `host/` + `shared/` 的清晰分层。
 */
export * from './host/index.js';
