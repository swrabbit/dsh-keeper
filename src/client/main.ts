/**
 * DSH Omni Keeper — 客户端入口。
 *
 * 向宿主 Web UI 的模块加载器注册插件模块：侧栏入口、主管理面板、
 * 设置分区与「更多」菜单行都由 applyPlugin 装配。这里只做注册，
 * 不持有任何界面状态。esbuild 把本文件打成单文件 IIFE（dist/client.js），
 * React 由宿主通过 factory(require) 注入，交给 core/react 的单例。
 */

import { applyPlugin } from './apply.js';
import { setReact } from './core/react.js';
import { SidebarLauncher } from './panel/sidebar-launcher.js';
import { MainPanel } from './panel/panel.js';

function apply(ctx: DshCtx) {
  return applyPlugin(ctx, { MainPanel, SidebarLauncher });
}

window.__ModuleLoader__.load({
  id: 'dsh-omni-keeper',
  factory(require: (name: string) => any) {
    setReact(require('react'));
    return {
      name: 'dsh-omni-keeper',
      inject: ['slots', 'locale', 'theme', 'layout', 'sessions', 'uiWorkspace'],
      apply,
    };
  },
});
