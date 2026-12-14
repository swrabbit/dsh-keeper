/**
 * DSH Keeper — client half.
 *
 * Registers the sidebar panel launcher, the main management panel, a
 * Settings → Plugins page and a row in the panel list's More menu. The UI is
 * built from plain React elements and host theme tokens only: no harness
 * client packages are required.
 */
import { applyPlugin } from './src/client/apply.js';
import { setReact } from './src/client/core/react.js';
import { SidebarLauncher } from './src/client/panel/sidebar-launcher.js';
import { MainPanel } from './src/client/panel/panel.js';

(function dshKeeperModule() {
/* --------------------------------------------------------------- apply */

function apply(ctx) {
  return applyPlugin(ctx, { MainPanel, SidebarLauncher });
}

window.__ModuleLoader__.load({
  id: 'dsh-keeper-plugin',
  factory(require) {
    setReact(require('react'));
    return { name: 'dsh-keeper', inject: ['slots', 'locale', 'theme', 'layout', 'sessions', 'uiWorkspace'], apply };
  },
});
})();
