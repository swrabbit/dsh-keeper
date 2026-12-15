/**
 * 提示音：内置音色合成、自定义音频文件播放、浏览器自动播放解锁。
 */
import { asRecord } from '../../core/format.js';
import type { KeeperBridge } from '../../state/bridge.js';
import { normalizeNotifySettings, notificationPermission, notifyDebug, notifySoundGroup } from './notify-policy.js';

/** 本模块给 AudioContext 挂的共享主总线（限幅器）。 */
interface NotifyAudio extends AudioContext {
  __ssNotifyMaster?: GainNode;
}

/** 共享的 AudioContext，首次播放时才创建。 */
export let notifyAudio: NotifyAudio | null = null;

/** 自定义提示音复用的 audio 元素。 */
export let notifyFileAudio: HTMLAudioElement | null = null;

/** 内置音的峰值增益，留出余量，两个音符叠加也不削波。 */
export const NOTIFY_TONE_PEAK = 0.8;

/** 是否已挂过自动播放解锁监听，挂过就不重复挂。 */
export let notifyAudioUnlocked = false;

/** 上下文挂起时挂一次性的指针与键盘监听，首次交互就把播放解锁。 */
export function armNotifyAudioUnlock(audio: NotifyAudio | null | undefined) {
  if (notifyAudioUnlocked || !audio) return;
  notifyAudioUnlocked = true;
  if (audio.state !== 'suspended' || typeof document === 'undefined') return;
  const unlock = () => {
    try {
      void audio.resume();
    } catch (error) {
      /* ignore */
    }
  };
  document.addEventListener('pointerdown', unlock, { once: true });
  document.addEventListener('keydown', unlock, { once: true });
}

/** 用 WebAudio 合成提示音：普通音上行两音，错误与停止下行两音；返回是否真的发声。 */
export function playNotifyTone(kind: unknown, volume: unknown): boolean {
  try {
    const AudioCtor = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
    if (!AudioCtor) return false;
    const level = Math.max(0, Math.min(1, (Number.isFinite(Number(volume)) ? Number(volume) : 100) / 100));
    if (level <= 0) return false;
    if (!notifyAudio) notifyAudio = new AudioCtor();
    const audio = notifyAudio;
    armNotifyAudioUnlock(audio);

    // One master bus per context: the limiter only catches the overlap of the
    // two notes so the raised level never clips.
    let master = audio.__ssNotifyMaster;
    if (!master) {
      const compressor = audio.createDynamicsCompressor();
      compressor.threshold.value = -3;
      compressor.knee.value = 0;
      compressor.ratio.value = 20;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.2;
      master = audio.createGain();
      master.gain.value = 1;
      master.connect(compressor);
      compressor.connect(audio.destination);
      audio.__ssNotifyMaster = master;
    }
    const bus = master;

    const schedule = () => {
      const peak = NOTIFY_TONE_PEAK * level;
      // [frequency, offset seconds, duration seconds] — one shared normal cue for
      // finished and waiting-for-input tasks (the ascending "ding-dong",
      // 660 → 880Hz). "error"/"stopped" deliberately drops into a low, falling
      // two-note motif (F4 → C4, 0.3s total) so an abnormal interruption is
      // audibly different even at low volume: darker register, downward motion.
      // This mirrors the "interrupted" cue of desktop agents.
      const notes: [number, number, number][] =
        kind === 'error' || kind === 'stopped'
          ? [[349.23, 0, 0.12], [261.63, 0.1, 0.2]]
          : [[660, 0, 0.26], [880, 0.14, 0.36]];
      const start = audio.currentTime + 0.02;
      for (const note of notes) {
        playToneNote(audio, bus, note[0], start + note[1], note[2], peak);
      }
    };

    // A suspended context skips notes scheduled in the past, so resume first and
    // only then anchor them to the fresh currentTime — this is what makes the
    // very first notification after page load audible.
    if (audio.state === 'suspended' && typeof audio.resume === 'function') {
      audio.resume().then(schedule, schedule);
    } else {
      schedule();
    }
    return true;
  } catch (error) {
    return false;
  }
}

/** 一个音符：正弦波加 8ms 淡入与指数淡出，避免爆音。 */
export function playToneNote(
  audio: BaseAudioContext,
  destination: AudioNode,
  frequency: number,
  start: number,
  duration: number,
  peak: number,
): void {
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, peak), start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

/** 播放通知音：自定义音优先，读不到或播放失败回落到内置音；音效关闭时直接返回 false。 */
export async function playNotificationSound(
  bridge: KeeperBridge | null | undefined,
  kind: unknown,
  settings: unknown,
): Promise<boolean> {
  const config = normalizeNotifySettings(settings);
  if (config.sound === 'none') return false;
  const group = notifySoundGroup(kind);
  const entry = config.sounds[group];
  notifyDebug(bridge, 'sound-start', {
    kind,
    group,
    volume: config.volume,
    custom: Boolean(entry && entry.name),
    permission: notificationPermission(),
  });
  if (entry && entry.name && bridge && typeof bridge.api === 'function') {
    try {
      const result = asRecord(await bridge.api('readNotificationSound', { kind: group }));
      const data = typeof result.data === 'string' ? result.data : '';
      if (data && typeof Audio !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
        const binary = atob(data);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
        const blob = new Blob([bytes], { type: typeof result.mime === 'string' ? result.mime : 'audio/mpeg' });
        const url = URL.createObjectURL(blob);
        if (!notifyFileAudio) notifyFileAudio = new Audio();
        notifyFileAudio.pause();
        notifyFileAudio.src = url;
        notifyFileAudio.volume = Math.max(0, Math.min(1, config.volume / 100));
        notifyFileAudio.onended = () => {
          try {
            URL.revokeObjectURL(url);
          } catch (error) {
            /* ignore */
          }
        };
        await notifyFileAudio.play();
        return true;
      }
    } catch (error) {
      /* fall back to the built-in tone */
    }
  }
  const result = playNotifyTone(kind, config.volume);
  notifyDebug(bridge, 'sound-tone', { kind, result });
  return result;
}
