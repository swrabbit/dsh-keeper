/**
 * Keeper 面板的集中状态（第一片：面板壳层共享状态）。
 *
 * 定位：只收「被多个视图读取或改动」的状态。纯局部 UI 状态（单个抽屉展开、hover 预览、
 * 详情的动画中间态）继续留在各自视图里，避免 store 变成什么都装的口袋。
 *
 * 用法：面板外壳调用一次 `useKeeperStore()`，用同名变量解构出来，下游视图无需改写引用；
 * 后续批次再按域往里加字段，每一批都单独验证。
 */
import { React } from '../core/react.js';
import { readBootstrapCache } from './bridge.js';

/** 面板壳层共享状态：bootstrap 数据、加载错误、忙碌中、当前标签、会话选择、全局提示与对话框。 */
export function useKeeperStore() {
  const [boot, setBoot] = React.useState(() => readBootstrapCache());
  const [loadError, setLoadError] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [tab, setTab] = React.useState('sessions');
  const [selected, setSelected] = React.useState(() => new Set());
  const [toast, setToast] = React.useState(null);
  const [toastHovered, setToastHovered] = React.useState(false);
  const [confirm, setConfirm] = React.useState(null);
  const [outcome, setOutcome] = React.useState(null);
  const [tick, setTick] = React.useState(0);
  const [reloadKey, setReloadKey] = React.useState(0);

  return {
    boot,
    setBoot,
    loadError,
    setLoadError,
    busy,
    setBusy,
    tab,
    setTab,
    selected,
    setSelected,
    toast,
    setToast,
    toastHovered,
    setToastHovered,
    confirm,
    setConfirm,
    outcome,
    setOutcome,
    tick,
    setTick,
    reloadKey,
    setReloadKey,
  };
}
