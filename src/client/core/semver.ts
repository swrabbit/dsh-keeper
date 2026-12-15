/**
 * semver 解析比较与 DSH 版本兼容判定。
 */

/** 解析后的版本：`pre` 为预发布段（无预发布时为空数组）。 */
export interface SemverText {
  major: number;
  minor: number;
  patch: number;
  pre: string[];
}

/** 兼容判定不可解释的原因；`unknown` 只在两条输入都缺时出现。 */
export type CompatibilityReason =
  | 'unknown'
  | 'ok'
  | 'mismatch'
  | 'missing-version'
  | 'missing-range'
  | 'unparsable';

/** 兼容判定结果：`satisfied` 为 null 表示「说不清」（缺版本或缺范围或无法解析）。 */
export interface CompatibilityState {
  version: string;
  range: string;
  satisfied: boolean | null;
  reason: CompatibilityReason;
}

/** 宿主版本探测用的全局 wire 与 boot 形状，两者都只取一个版本字段。 */
interface BootLike {
  dshVersion?: unknown;
  engineRange?: unknown;
}

/** 文案函数：只按 key 取字符串（调用方传进来的 t 通常还带参数，这里取最窄形状）。 */
export type LabelTranslator = (key: string) => string;

/** 解析 `x.y.z[-pre][+build]`；构建元数据丢掉，格式不对返回 null。 */
export function parseSemverText(value: unknown): SemverText | null {
  const match = String(value ?? '')
    .trim()
    .match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    pre: match[4] ? match[4].split('.') : [],
  };
}

/** 比较两个版本：返回 -1 / 0 / 1；预发布段按 semver 规则（数字段小于字母段）逐段比。 */
export function compareSemverText(left: SemverText, right: SemverText): number {
  for (const key of ['major', 'minor', 'patch'] as const) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
  }
  if (left.pre.length === 0 && right.pre.length === 0) return 0;
  if (left.pre.length === 0) return 1;
  if (right.pre.length === 0) return -1;
  const length = Math.max(left.pre.length, right.pre.length);
  for (let index = 0; index < length; index += 1) {
    const a = left.pre[index];
    const b = right.pre[index];
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    const aNumber = /^\d+$/.test(a);
    const bNumber = /^\d+$/.test(b);
    if (aNumber && bNumber) {
      const diff = Number(a) - Number(b);
      if (diff !== 0) return diff < 0 ? -1 : 1;
    } else if (aNumber !== bNumber) {
      return aNumber ? -1 : 1;
    } else if (a !== b) {
      return a < b ? -1 : 1;
    }
  }
  return 0;
}

/**
 * 判断版本是否落在范围内：支持 `||` 或组、空格分隔的与条件，以及 `>=`/`>`/`<=`/`<`/`=`/`^`/`~`。
 * 任一侧解析不了就返回 null，表示「说不清」而不是不满足。
 */
export function semverSatisfiesText(version: unknown, range: unknown): boolean | null {
  const current = parseSemverText(version);
  if (!current || !range) return null;
  for (const alternative of String(range).split('||')) {
    const parts = alternative.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) continue;
    let matched = true;
    for (const part of parts) {
      const parsed = part.match(/^(>=|<=|>|<|=|\^|~)?(.+)$/);
      if (!parsed) {
        matched = false;
        break;
      }
      const operator = parsed[1] ?? '=';
      const target = parseSemverText(parsed[2]);
      if (!target) {
        matched = false;
        break;
      }
      if (operator === '^' || operator === '~') {
        const upper =
          operator === '^'
            ? target.major > 0
              ? { major: target.major + 1, minor: 0, patch: 0, pre: [] }
              : target.minor > 0
                ? { major: 0, minor: target.minor + 1, patch: 0, pre: [] }
                : { major: 0, minor: 0, patch: target.patch + 1, pre: [] }
            : { major: target.major, minor: target.minor + 1, patch: 0, pre: [] };
        if (compareSemverText(current, target) < 0 || compareSemverText(current, upper) >= 0) {
          matched = false;
          break;
        }
        continue;
      }
      const comparison = compareSemverText(current, target);
      const passed =
        operator === '>='
          ? comparison >= 0
          : operator === '>'
            ? comparison > 0
            : operator === '<='
              ? comparison <= 0
              : operator === '<'
                ? comparison < 0
                : comparison === 0;
      if (!passed) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

/** 取客户端看到的宿主版本：优先 `__DSH_BOOT__.release.version`，其次 boot 载荷，都没有返回空串。 */
export function detectClientDshVersion(boot: unknown): string {
  try {
    const wire = globalThis.__DSH_BOOT__;
    const releaseVersion = wire && wire.release && wire.release.version;
    if (typeof releaseVersion === 'string' && releaseVersion) return releaseVersion;
  } catch {
    /* ignore */
  }
  const payload = boot && typeof boot === 'object' ? (boot as BootLike) : null;
  if (payload && typeof payload.dshVersion === 'string' && payload.dshVersion) return payload.dshVersion;
  return '';
}

/** 汇总一次兼容判定：`satisfied` 为 null 表示缺版本、缺范围或解析失败，靠 `reason` 区分。 */
export function compatibilityState(boot: unknown): CompatibilityState {
  const payload = boot && typeof boot === 'object' ? (boot as BootLike) : null;
  const version = detectClientDshVersion(boot);
  const range = payload && typeof payload.engineRange === 'string' ? payload.engineRange : '';
  let satisfied: boolean | null = null;
  let reason: CompatibilityReason = 'unknown';
  if (!version) {
    reason = 'missing-version';
  } else if (!range) {
    reason = 'missing-range';
  } else {
    const result = semverSatisfiesText(version, range);
    if (result === true) {
      satisfied = true;
      reason = 'ok';
    } else if (result === false) {
      satisfied = false;
      reason = 'mismatch';
    } else {
      reason = 'unparsable';
    }
  }
  return { version, range, satisfied, reason };
}

/** 兼容状态的一词标签：缺版本按「兼容」显示，其余说不清的情况统一显示未知。 */
export function compatibilityLabel(boot: unknown, t: LabelTranslator): string {
  const { satisfied, reason } = compatibilityState(boot);
  if (satisfied === true) return t('compatOk');
  if (satisfied === false) return t('compatBad');
  if (reason === 'missing-version') return t('compatOk');
  return t('compatUnknown');
}

/** 兼容状态的详细说明：文案里的 `{range}` / `{version}` 用实际值替换。 */
export function compatibilityReasonLabel(boot: unknown, t: LabelTranslator): string {
  const state = compatibilityState(boot);
  if (state.reason === 'ok') {
    return t('compatReasonOk').replace('{range}', state.range).replace('{version}', state.version);
  }
  if (state.reason === 'mismatch') {
    return t('compatReasonMismatch').replace('{range}', state.range).replace('{version}', state.version);
  }
  if (state.reason === 'missing-version') return t('compatReasonNoVersion');
  if (state.reason === 'missing-range') return t('compatReasonNoRange');
  return t('compatReasonUnparsable');
}
