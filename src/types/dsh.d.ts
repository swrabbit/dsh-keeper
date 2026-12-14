/**
 * DSH Web 客户端运行时声明。
 *
 * 宿主没有官方类型包，这里的签名按实测行为描述：不确定的地方标 @unknown，
 * 允许先用宽类型承接，但不要用 @ts-ignore 掩盖真实错误（见 TODO-MIGRATION 5.3）。
 */

interface DshModuleLoader {
  /** 注册一个客户端模块；`factory` 内可通过 `require` 取宿主注入的包（如 react）。 */
  load(options: {
    id: string;
    factory(require: (name: string) => any): any;
  }): void;
}

interface Window {
  __ModuleLoader__: DshModuleLoader;
}

/**
 * File System Access API 的部分形状：只有 Chromium 提供，缺失时 download 回退到 a[download]。
 * @unknown 只声明实际用到的成员，宿主是否支持靠运行时判 typeof。
 */
interface DshWritableStream {
  write(data: Blob | string): Promise<void>;
  close(): Promise<void>;
}

interface DshFileHandle {
  createWritable(): Promise<DshWritableStream>;
}

interface Window {
  showSaveFilePicker?(options?: { suggestedName?: string }): Promise<DshFileHandle>;
}

/**
 * Safari / 旧 WebKit 前缀的 AudioContext：提示音合成按 `AudioContext ?? webkitAudioContext` 取构造器，
 * 两边都不存在时静默跳过播放。
 */
interface Window {
  webkitAudioContext?: typeof AudioContext;
}

/**
 * 全局轻提示节点（`#ss-global-toast`）上挂的自动关闭定时器句柄，
 * 由快速跳转的 `notify` 自行设置与清理；DOM 类型里没有这个私有字段。
 */
interface HTMLElement {
  __ssTimer?: ReturnType<typeof setTimeout>;
}

/**
 * Electron 主进程在 process 上挂了 resourcesPath（@types/node 不声明）。
 * 宿主版本探测只读这一个字段，缺失时按「探测不到」处理。
 */
declare namespace NodeJS {
  interface Process {
    resourcesPath?: string;
  }
}

/** 宿主注入的 ctx：只声明当前用到的成员。@unknown 具体字段含义待实测补齐。 */
interface DshCtx {
  effect(fn: () => void | (() => void), label?: string): void;
  locale: {
    register(ns: string, dict: Record<string, unknown>): void;
    t?(ns: string, key: string, params?: Record<string, unknown>): string;
  };
  slots: Record<string, any>;
  theme: Record<string, any>;
  layout: Record<string, any>;
  sessions: Record<string, any>;
  uiWorkspace: Record<string, any>;
}
