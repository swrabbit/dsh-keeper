/**
 * 宿主侧路径：DSH 数据目录、状态文件、回收站、备份与 profile 配置位置。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { LEGACY_NS, NS } from '../shared/constants.js';
import { TRANSLATIONS_FILE } from './constants.js';

/**
 * 包元信息：只声明当前用到的字段，其余原样透传。
 * 找不到 package.json 或解析失败时返回空对象，因此所有字段都是可选的。
 */
export interface PackageMeta {
  name?: string;
  version?: string;
  engines?: { dsh?: string };
  [key: string]: unknown;
}

/** 本包的 package.json 内容，找不到或解析失败时是空对象。 */
export const PACKAGE_META: PackageMeta = readPackageMeta();

/** 声明的 DSH 引擎版本范围；未声明时为空串。 */
export const ENGINE_RANGE = typeof PACKAGE_META?.engines?.dsh === 'string' ? PACKAGE_META.engines.dsh : '';

/**
 * 从当前文件所在目录向上找 package.json。
 * 入口既可能在包根（开发/测试），也可能在 dist/（构建产物），不能写死相对层级。
 */
export function readPackageMeta(): PackageMeta {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i += 1) {
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as PackageMeta;
      if (meta && meta.name) return meta;
    } catch {
      /* 继续向上一层找 */
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return {};
}

/** 探测宿主版本：先看环境变量，再看 app.asar 里的清单，都拿不到就返回空串。 */
export function detectHostVersion(): string {
  const fromEnv = process.env.DSH_VERSION || process.env.DSH_DESKTOP_VERSION || '';
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  try {
    if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
      const manifestPath = path.join(process.resourcesPath, 'app.asar', 'dsh', 'package.json');
      if (fs.existsSync(manifestPath)) {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { version?: unknown };
        if (typeof manifest?.version === 'string') return manifest.version;
      }
    }
  } catch {
    /* host version detection is best effort */
  }
  return '';
}
/* ------------------------------------------------------------------ paths */

/** DSH 数据根目录：`DSH_HOME` 优先，默认 `~/.dsh`。 */
export function dshHome(): string {
  const fromEnv = process.env.DSH_HOME;
  if (typeof fromEnv === 'string' && fromEnv.trim().length > 0) return fromEnv;
  return path.join(os.homedir(), '.dsh');
}

/** 存储根目录，宿主把各插件的命名空间都放在这里。 */
export function storagesDir(): string {
  return path.join(dshHome(), 'storages');
}

/** 本插件的数据目录：状态、回收站、提示音、备份都落在这里。 */
export function dataDir(): string {
  return path.join(storagesDir(), NS);
}

/** 改名前旧命名空间的数据目录，仅供迁移读取。 */
export function legacyDataDir(): string {
  return path.join(storagesDir(), LEGACY_NS);
}

/** 递归复制目录树，只补目标里缺的文件，已存在的一律不覆盖。 */
export function copyMissingTree(from: string, to: string): void {
  const stat = fs.statSync(from);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from)) copyMissingTree(path.join(from, name), path.join(to, name));
    return;
  }
  if (!fs.existsSync(to)) fs.copyFileSync(from, to);
}

/**
 * Move an old `storages/sidebar-studio` tree into the new data directory without
 * overwriting anything the user already created under the new name. The old
 * directory is left in place as a one-version rollback.
 */
export const MIGRATION_MARKER = '.dsh-keeper-migrated';

/**
 * 把旧命名空间的数据搬进新目录，只补缺失文件；成功后写标记，避免重复搬运。
 * 已迁移过、旧目录不存在或出现 IO 错误时返回 false。
 */
export function migrateLegacyData(): boolean {
  const target = dataDir();
  const legacy = legacyDataDir();
  if (path.resolve(target) === path.resolve(legacy)) return false;
  try {
    if (!fs.existsSync(legacy)) return false;
    if (fs.existsSync(path.join(target, MIGRATION_MARKER))) return false;
    fs.mkdirSync(target, { recursive: true });
    for (const name of fs.readdirSync(legacy)) {
      copyMissingTree(path.join(legacy, name), path.join(target, name));
    }
    fs.writeFileSync(path.join(target, MIGRATION_MARKER), `${new Date().toISOString()}\n`, 'utf8');
    return true;
  } catch (error) {
    const detail = error instanceof Error ? error.message : error;
    console.warn('[dsh-keeper] legacy data migration failed:', detail);
    return false;
  }
}

/** 插件状态文件 `state.json`。 */
export function stateFile(): string {
  return path.join(dataDir(), 'state.json');
}

/** 会话回收站目录。 */
export function trashRoot(): string {
  return path.join(dataDir(), 'trash');
}

/** 自定义提示音目录，每个通知类型一个文件。 */
export function soundsDir(): string {
  return path.join(dataDir(), 'sounds');
}

/** 宿主维护的工作区注册表，插件只读。 */
export function workspaceFile(): string {
  return path.join(storagesDir(), 'workspace.json');
}

/** 会话日志根目录。 */
export function sessionsRoot(): string {
  return path.join(dshHome(), 'sessions');
}
/* ------------------------------------------------------ profile patch layer */

/** profile 目录：`DSH_PROFILE_DIR` 优先，默认 `~/.dsh/profiles/desktop`。 */
export function profileDir(): string {
  const fromEnv = process.env.DSH_PROFILE_DIR;
  if (typeof fromEnv === 'string' && fromEnv.trim().length > 0) return fromEnv;
  return path.join(dshHome(), 'profiles', 'desktop');
}

/** profile 的补丁文件，插件启用/禁用状态以 override 形式写在这里。 */
export function profilePatchFile(): string {
  return path.join(profileDir(), 'cordis.patch.yml');
}

/** 会话标题翻译词典文件。 */
export function translationsFile(): string {
  return path.join(dataDir(), TRANSLATIONS_FILE);
}

/** 通知链路诊断日志的路径，供 `notify-queue` 追写。 */
export const NOTIFY_DEBUG_PATH = (): string => path.join(dataDir(), 'notify-debug.log');

/** 备份目录，每份备份一个子目录。 */
export function backupDir(): string {
  return path.join(dataDir(), 'backups');
}
