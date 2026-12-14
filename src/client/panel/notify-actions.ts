/**
 * 通知动作层：设置补丁与防抖保存、恢复默认、页面顶部提示、权限申请与复查、测试通知、
 * 提示音试听 / 选择 / 上传 / 清除。
 *
 * 原先是 MainPanel 内的一组闭包；搬成工厂后由 MainPanel 传入 deps 并解构返回值。
 * notifyNote 是导出动作工厂的依赖，因此本工厂必须在 createExportActions 之前调用。
 */
import { normalizeNotifySettings, notificationPermission, requestNotificationPermission } from '../views/notify/notify-policy.js';
import { playNotificationSound } from '../views/notify/notify-audio.js';
import { showDesktopNotification } from '../views/notify/notifier.js';
import { showActionNote } from '../ui/action-notes.js';

/** 把本地文件读成 base64 数据（保留 dataURL 前缀，与宿主解析保持一致）。 */
function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(reader.error || new Error('read failed'));
      reader.readAsDataURL(file);
    } catch (error) {
      reject(error);
    }
  });
}

export function createNotifyActions(deps) {
  const {
    t,
    bridge,
    boot,
    notifySettings,
    setBoot,
    setToast,
    setNotifyBusy,
    setNotifyPermission,
    notifyOpenSession,
    notifySaveTimerRef,
    notifyFileRef,
    pendingSoundGroupRef,
  } = deps;

  // 通知页的状态反馈统一用顶部居中的 operation note（与插件页一致），不用底部 toast。
  const notifyNote = (target, text, tone?) => {
    if (typeof showActionNote === 'function') showActionNote(target || null, text, tone);
    else setToast({ text });
  };

  const updateNotify = (patch) => {
    const current = normalizeNotifySettings(boot && boot.state && boot.state.settings ? boot.state.settings.notifications : null);
    const next = normalizeNotifySettings({ ...current, ...patch });

    setBoot((previous) =>
      previous
        ? {
            ...previous,
            state: {
              ...previous.state,
              settings: { ...((previous.state && previous.state.settings) || {}), notifications: next },
            },
          }
        : previous,
    );

    if (notifySaveTimerRef.current) clearTimeout(notifySaveTimerRef.current);
    notifySaveTimerRef.current = setTimeout(() => {
      notifySaveTimerRef.current = null;
      bridge.api('saveSettings', { settings: { notifications: next } }).catch((error) => {
        setToast({ text: (t('notifySaveFailed') || 'save failed') + ': ' + (error && error.message ? error.message : String(error)) });
      });
    }, 220);
  };

  const resetNotify = async () => {
    const previous = normalizeNotifySettings(notifySettings);

    if (notifySaveTimerRef.current) {
      clearTimeout(notifySaveTimerRef.current);
      notifySaveTimerRef.current = null;
    }

    const defaults = normalizeNotifySettings(null);

    setBoot((previousBoot) =>
      previousBoot
        ? {
            ...previousBoot,
            state: {
              ...previousBoot.state,
              settings: { ...((previousBoot.state && previousBoot.state.settings) || {}), notifications: defaults },
            },
          }
        : previousBoot,
    );

    try {
      await bridge.api('saveSettings', { settings: { notifications: defaults } });
      setToast({ text: t('notifyResetDone'), undoValue: { kind: 'notify', settings: previous } });
    } catch (error) {
      setToast({ text: (t('notifySaveFailed') || 'save failed') + ': ' + (error && error.message ? error.message : String(error)) });
    }
  };

  const grantNotifications = async (event) => {
    setNotifyBusy(true);

    try {
      const permission = await requestNotificationPermission();
      setNotifyPermission(permission);
      if (permission === 'granted') notifyNote(event && event.currentTarget, t('notifyPermissionGrantedToast'), 'success');
      else if (permission === 'denied') notifyNote(event && event.currentTarget, t('notifyPermissionDeniedToast'), 'warning');
    } finally {
      setNotifyBusy(false);
    }
  };

  const recheckNotifications = (event) => {
    const next = notificationPermission();
    setNotifyPermission(next);

    const text = next === 'granted'
      ? t('notifyPermissionGrantedToast')
      : next === 'denied' ? t('notifyRecheckDenied') : t('notifyRecheckDefault');
    notifyNote(event && event.currentTarget, text, next === 'granted' ? 'success' : 'warning');

    return next;
  };

  const sendTestNotification = (event) => {
    const title = t('notifyTestTitle');
    const body = t('notifyTestBody');
    const delivered = showDesktopNotification(title, body, 'dsh-keeper-test', () => notifyOpenSession(''));
    notifyNote(
      event && event.currentTarget,
      delivered ? t('notifyTestSent') : t('notifyTestFailed'),
      delivered ? 'warning' : 'error',
    );

    // 测试按钮属于试听：即使所有提醒渠道都关着，也照样弹通知、出声。
    void playNotificationSound(bridge, 'done', { ...notifySettings, enabled: true, system: true, sound: 'system' });
  };

  const previewNotifySound = (kind) => {
    void playNotificationSound(bridge, kind === 'error' || kind === 'stopped' ? 'error' : 'done', notifySettings);
  };

  const pickNotifySound = (group) => {
    pendingSoundGroupRef.current = group;
    const input = notifyFileRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  };

  const uploadNotifySound = async (group, file) => {
    if (!file) return;

    if (typeof file.size === 'number' && file.size > 2 * 1024 * 1024) {
      notifyNote(null, t('notifySoundTooLarge'), true);
      return;
    }

    setNotifyBusy(true);

    try {
      const data = await readFileAsBase64(file);
      const result = await bridge.api('saveNotificationSound', { kind: group, name: file.name, data });
      const nextSounds = {
        ...notifySettings.sounds,
        [group]: { name: result && result.name ? result.name : file.name },
      };
      await updateNotify({ sounds: nextSounds });
      notifyNote(null, t('notifySoundSaved'));
      void playNotificationSound(bridge, group === 'interrupt' ? 'error' : 'done', {
        ...notifySettings,
        sounds: nextSounds,
      });
    } catch (error) {
      setToast({
        text: (t('notifySoundSaveFailed') || 'save failed') + ': ' + (error && error.message ? error.message : String(error)),
      });
    } finally {
      setNotifyBusy(false);
    }
  };

  const clearNotifySound = async (group) => {
    setNotifyBusy(true);

    try {
      await bridge.api('clearNotificationSound', { kind: group });
      const nextSounds = { ...notifySettings.sounds, [group]: { name: '' } };
      await updateNotify({ sounds: nextSounds });
      notifyNote(null, t('notifySoundResetDone'));
    } catch (error) {
      setToast({
        text: (t('notifySoundSaveFailed') || 'save failed') + ': ' + (error && error.message ? error.message : String(error)),
      });
    } finally {
      setNotifyBusy(false);
    }
  };

  return {
    notifyNote,
    updateNotify,
    resetNotify,
    grantNotifications,
    recheckNotifications,
    sendTestNotification,
    previewNotifySound,
    pickNotifySound,
    uploadNotifySound,
    clearNotifySound,
  };
}
