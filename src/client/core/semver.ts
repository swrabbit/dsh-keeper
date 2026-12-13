/**
 * semver 解析比较与 DSH 版本兼容判定。
 */
export function parseSemverText(value) {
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
export function compareSemverText(left, right) {
  for (const key of ['major', 'minor', 'patch']) {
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
export function semverSatisfiesText(version, range) {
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
export function detectClientDshVersion(boot) {
  try {
    const wire = globalThis.__DSH_BOOT__;
    const releaseVersion = wire && wire.release && wire.release.version;
    if (typeof releaseVersion === 'string' && releaseVersion) return releaseVersion;
  } catch {
    /* ignore */
  }
  if (boot && typeof boot.dshVersion === 'string' && boot.dshVersion) return boot.dshVersion;
  return '';
}
export function compatibilityState(boot) {
  const version = detectClientDshVersion(boot);
  const range = boot && typeof boot.engineRange === 'string' ? boot.engineRange : '';
  let satisfied = null;
  let reason = 'unknown';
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
export function compatibilityLabel(boot, t) {
  const { satisfied, reason } = compatibilityState(boot);
  if (satisfied === true) return t('compatOk');
  if (satisfied === false) return t('compatBad');
  if (reason === 'missing-version') return t('compatOk');
  return t('compatUnknown');
}
export function compatibilityReasonLabel(boot, t) {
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
