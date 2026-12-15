/**
 * 通知权限帮助卡片：平台判定 + 锚定气泡。
 *
 * 气泡故意用原生 DOM 构建：插件打包产物里没有 react-dom，且卡片必须
 * 逃出面板的 overflow 裁剪，靠 position: fixed 挂在 body 上。
 */

/** 帮助卡片区分的平台：mac、win 与网页端。 */
export type NotifyHelpPlatform = 'mac' | 'win' | 'web';

/** 帮助卡片上的一行动作：标签 + 是否主按钮 + 点击回调。 */
export interface NotifyHelpAction {
  label: string;
  primary?: boolean;
  onClick: () => void;
}

/** 帮助卡片入参：锚点、标题、步骤、动作行与关闭回调。 */
export interface NotifyHelpOptions {
  anchor: HTMLElement;
  title: string;
  steps: string[];
  actions: NotifyHelpAction[];
  closeLabel?: string;
  onClose?: () => void;
}

/** 卡片句柄：关闭（可顺带记下「不再提示」）与重新定位。 */
export interface NotifyHelpHandle {
  close(notify?: boolean): void;
  reposition(): void;
}

// 判断当前宿主平台，决定帮助文案与「复制设置路径」动作是否出现
export function notifyHelpPlatform(): NotifyHelpPlatform {
  try {
    const ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
    const proc = (globalThis as any).process;
    const electron = /electron/i.test(ua) || Boolean(proc && proc.versions && proc.versions.electron);
    if (electron) return /mac/i.test(ua) ? 'mac' : 'win';
  } catch (error) {
    /* fall through to web */
  }
  return 'web';
}

// 在锚点元素旁弹出帮助卡片，返回 close / reposition 两个句柄
export function openNotifyHelpCard(options: NotifyHelpOptions): NotifyHelpHandle {
  const { anchor, title, steps, actions, closeLabel, onClose } = options;
  const root = document.createElement('div');
  root.className = 'ss-helpcard';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', title);
  const heading = document.createElement('h5');
  heading.textContent = title;
  root.appendChild(heading);
  const list = document.createElement('div');
  list.className = 'ss-helpsteps';
  steps.forEach((step, index) => {
    const item = document.createElement('div');
    item.className = 'ss-helpstep';
    const num = document.createElement('span');
    num.className = 'ss-helpnum';
    num.textContent = String(index + 1);
    const text = document.createElement('span');
    text.textContent = step;
    item.appendChild(num);
    item.appendChild(text);
    list.appendChild(item);
  });
  root.appendChild(list);
  const tail = document.createElement('span');
  tail.className = 'ss-helptail';
  root.appendChild(tail);
  const foot = document.createElement('div');
  foot.className = 'ss-helpactions';
  actions.forEach((action) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ss-btn' + (action.primary ? '' : ' quiet');
    button.textContent = action.label;
    button.addEventListener('click', () => action.onClick());
    foot.appendChild(button);
  });
  root.appendChild(foot);
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'ss-helpclose';
  closeButton.setAttribute('aria-label', closeLabel || title);
  closeButton.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>';
  closeButton.addEventListener('click', () => close(true));
  root.appendChild(closeButton);
  document.body.appendChild(root);

  let disposed = false;

  // 以锚点为中心定位，优先放在上方，空间不足时改放下方
  const place = () => {
    if (disposed || !document.body.contains(anchor) || !document.body.contains(root)) return;
    const gap = 8;
    const margin = 8;
    const rect = anchor.getBoundingClientRect();
    const width = root.offsetWidth || 300;
    const height = root.offsetHeight || 160;
    const centerX = rect.left + rect.width / 2;
    const left = Math.max(margin, Math.min(centerX - width / 2, window.innerWidth - width - margin));
    const above = rect.top - gap - height >= margin;
    const top = above ? rect.top - gap - height : rect.bottom + gap;
    root.style.left = `${Math.round(left)}px`;
    root.style.top = `${Math.round(top)}px`;
    root.classList.toggle('below', !above);
    const tailX = Math.max(14, Math.min(centerX - left - 5, width - 24));
    tail.style.left = `${Math.round(tailX)}px`;
  };
  place();

  const onResize = () => place();
  const onScroll = () => place();
  const onPointer = (event: PointerEvent) => {
    if (disposed) return;
    if (root.contains(event.target as Node) || anchor.contains(event.target as Node)) return;
    close(true);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close(true);
    }
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('scroll', onScroll, true);
  document.addEventListener('pointerdown', onPointer, true);
  document.addEventListener('keydown', onKey, true);

  // 关闭并解绑全部监听，焦点交还锚点
  function close(notify = false) {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('pointerdown', onPointer, true);
    document.removeEventListener('keydown', onKey, true);
    root.remove();
    try {
      anchor.focus();
    } catch (error) {
      /* ignore */
    }
    if (notify === true && typeof onClose === 'function') onClose();
  }

  const first = foot.querySelector('button');
  if (first) first.focus();
  return { close, reposition: place };
}
