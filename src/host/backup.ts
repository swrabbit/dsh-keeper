/**
 * 宿主侧备份：tar 打包解包，备份创建、预览、恢复与补装插件。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pickLocalized, readPluginInventory } from './plugins-inventory.js';
import { BACKUP_FORMAT } from './constants.js';
import { backupDir, detectHostVersion, trashRoot } from './paths.js';
import { readTrash, sanitizeTrashId, trashDirOf } from './sessions-write.js';
import { fail, readState, writeState } from './state.js';
import { PLUGIN_VERSION } from '../shared/constants.js';

export function backupStamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}
export function backupFileName(date = new Date()) {
  return `dsh-keeper-backup-${backupStamp(date)}.tar.gz`;
}
export function backupPathOf(name) {
  if (typeof name !== 'string' || !/^dsh-keeper-backup-[A-Za-z0-9_-]+\.tar\.gz$/.test(name)) {
    throw fail('BAD_BACKUP_NAME', 'Invalid backup file name');
  }
  return path.join(backupDir(), name);
}
export function listBackupFiles() {
  let names = [];
  try {
    names = fs.readdirSync(backupDir());
  } catch {
    return [];
  }
  const files = [];
  for (const name of names) {
    if (!name.endsWith('.tar.gz')) continue;
    try {
      const stat = fs.statSync(path.join(backupDir(), name));
      if (stat.isFile()) files.push({ name, size: stat.size, mtime: Math.round(stat.mtimeMs) });
    } catch {
      /* skip unreadable entries */
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  return files;
}
export function backupDelete(payload) {
  const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
  const file = backupPathOf(name);
  const root = path.resolve(backupDir());
  const resolved = path.resolve(file);
  if (resolved !== path.join(root, name)) throw fail('BAD_BACKUP_NAME', 'Invalid backup file name');
  try {
    fs.unlinkSync(resolved);
  } catch (error) {
    if (error && error.code === 'ENOENT') throw fail('BACKUP_NOT_FOUND', 'Backup file not found');
    throw error;
  }
  return { ok: true, name };
}
export async function backupImport(ctx, payload) {
  const rawName = typeof payload?.name === 'string' ? path.basename(payload.name.trim()) : '';
  const data = typeof payload?.data === 'string' ? payload.data : '';
  if (!data) throw fail('BAD_BACKUP_DATA', 'Empty backup data');
  const buffer = Buffer.from(data, 'base64');
  if (buffer.length < 2 || buffer[0] !== 0x1f || buffer[1] !== 0x8b) throw fail('BAD_BACKUP_DATA', 'Not a gzip backup');
  if (buffer.length > 64 * 1024 * 1024) throw fail('BACKUP_TOO_LARGE', 'Backup file is too large');
  let name = rawName;
  if (!/^dsh-keeper-backup-[A-Za-z0-9_.-]+\.tar\.gz$/.test(name)) name = `dsh-keeper-backup-import-${backupStamp()}.tar.gz`;
  fs.mkdirSync(backupDir(), { recursive: true });
  let file = path.join(backupDir(), name);
  let suffix = 1;
  while (fs.existsSync(file)) {
    name = name.replace(/\.tar\.gz$/, `-${suffix}.tar.gz`);
    file = path.join(backupDir(), name);
    suffix += 1;
  }
  fs.writeFileSync(file, buffer);
  return { ok: true, name, size: buffer.length };
}
export function tarOctal(value, width) {
  return `${Math.max(0, Math.floor(value)).toString(8).padStart(width - 1, '0')}\0`;
}
export function tarHeader(name, size, mtime, type = '0') {
  const header = Buffer.alloc(512);
  let prefix = '';
  if (Buffer.byteLength(name, 'utf8') > 100) {
    const cut = name.lastIndexOf('/', 100);
    if (cut <= 0) throw fail('BACKUP_PATH_TOO_LONG', `Backup path is too long: ${name}`);
    prefix = name.slice(0, cut);
    name = name.slice(cut + 1);
    if (Buffer.byteLength(prefix, 'utf8') > 155 || Buffer.byteLength(name, 'utf8') > 100) {
      throw fail('BACKUP_PATH_TOO_LONG', `Backup path is too long: ${name}`);
    }
  }
  header.write(name, 0, 100, 'utf8');
  header.write(tarOctal(0o644, 8), 100, 8, 'ascii');
  header.write(tarOctal(0, 8), 108, 8, 'ascii');
  header.write(tarOctal(0, 8), 116, 8, 'ascii');
  header.write(tarOctal(size, 12), 124, 12, 'ascii');
  header.write(tarOctal(mtime, 12), 136, 12, 'ascii');
  header.fill(0x20, 148, 156);
  header.write(type, 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  if (prefix) header.write(prefix, 345, 155, 'utf8');
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  return header;
}
export function tarPack(entries) {
  const chunks = [];
  for (const entry of entries) {
    const data = entry.data;
    chunks.push(tarHeader(entry.name, data.length, Math.floor((entry.mtime ?? Date.now()) / 1000)));
    chunks.push(data);
    const padding = (512 - (data.length % 512)) % 512;
    if (padding > 0) chunks.push(Buffer.alloc(padding));
  }
  chunks.push(Buffer.alloc(1024));
  return Buffer.concat(chunks);
}
export function tarUnpack(buffer) {
  const entries = [];
  let offset = 0;
  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0+$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0+$/, '');
    const name = prefix ? `${prefix}/${rawName}` : rawName;
    const sizeText = header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
    const size = sizeText ? parseInt(sizeText, 8) : 0;
    const type = String.fromCharCode(header[156] || 0x30);
    offset += 512;
    if (!Number.isFinite(size) || size < 0) break;
    if (type === '0' || type === '\0' || type === ' ') {
      entries.push({ name, data: buffer.subarray(offset, offset + size) });
    }
    offset += Math.ceil(size / 512) * 512;
  }
  return entries;
}
export function backupFileOf(payload) {
  const raw = payload && typeof payload.path === 'string' ? payload.path.trim() : '';
  if (raw) {
    const file = path.resolve(raw);
    if (!/\.tar\.gz$/i.test(file)) throw fail('BAD_BACKUP_PATH', 'Invalid backup file path');
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      throw fail('BAD_BACKUP_PATH', 'Backup file not found');
    }
    if (!stat.isFile()) throw fail('BAD_BACKUP_PATH', 'Backup path is not a file');
    if (stat.size > 200 * 1024 * 1024) throw fail('BAD_BACKUP_PATH', 'Backup file is too large');
    return file;
  }
  return backupPathOf(payload?.name);
}
export function readBackupArchive(payload) {
  const file = backupFileOf(payload);
  const compressed = fs.readFileSync(file);
  const buffer = zlib.gunzipSync(compressed);
  const entries = tarUnpack(buffer);
  const map = new Map(entries.map((entry) => [entry.name, entry.data]));
  const manifest = JSON.parse(map.get('manifest.json')?.toString('utf8') ?? 'null');
  if (!manifest || manifest.format !== BACKUP_FORMAT) throw fail('BAD_BACKUP', 'Backup manifest is missing or unsupported');
  return { file, entries, map, manifest };
}
export function walkTrashFiles(root, relative = '') {
  const out = [];
  const dir = relative ? path.join(root, relative) : root;
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    const rel = relative ? `${relative}/${name}` : name;
    const full = path.join(root, rel);
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      continue;
    }
    if (stat.isDirectory()) out.push(...walkTrashFiles(root, rel));
    else if (stat.isFile()) out.push({ rel, size: stat.size, mtime: Math.round(stat.mtimeMs) });
  }
  return out;
}
export function isBackupPlugin(item) {
  if (!item || typeof item.moduleName !== 'string' || !item.moduleName) return false;
  if (item.official === true || item.removable === false) return false;
  if (item.source === 'local') return false;
  if (item.moduleName.startsWith('@deepseek-ai/')) return false;
  return true;
}
export function inventoryItemsOf(value) {
  if (Array.isArray(value)) return value;
  return Array.isArray(value?.items) ? value.items : [];
}
export async function backupPreview(ctx) {
  const trash = readTrash();
  const inventory = await readPluginInventory(ctx);
  const plugins = inventoryItemsOf(inventory).filter(isBackupPlugin).map((item) => ({
    name: item.moduleName,
    version: typeof item.version === 'string' ? item.version : '',
    enabled: item.enabled === true,
  }));
  fs.mkdirSync(backupDir(), { recursive: true });
  const backups = listBackupFiles();
  return {
    backupDir: backupDir(),
    trash: { count: trash.length, size: trash.reduce((sum, entry) => sum + (Number(entry.sizeBytes) || 0), 0) },
    plugins,
    lastBackup: backups[0] ?? null,
  };
}
export async function backupCreate(ctx, payload) {
  const includeTrash = payload?.trash !== false;
  const includeNotifications = payload?.notifications === true;
  const includePlugins = payload?.plugins === true;
  const notifications = Array.isArray(payload?.notificationLog)
    ? payload.notificationLog.filter((item) => item && typeof item === 'object').slice(0, 500)
    : [];
  const state = readState();
  const inventory = await readPluginInventory(ctx);
  const plugins = includePlugins ? inventoryItemsOf(inventory).filter(isBackupPlugin).map((item) => ({
    name: item.moduleName,
    version: typeof item.version === 'string' ? item.version : '',
    enabled: item.enabled === true,
    titleZh: typeof item.titleZh === 'string' ? item.titleZh : '',
    titleEn: pickLocalized(item.title) || '',
  })) : [];
  const trash = includeTrash ? readTrash() : [];
  const entries = [];
  const trashFiles = [];
  let trashBytes = 0;
  if (includeTrash) {
    for (const entry of trash) {
      const dir = trashDirOf(entry.trashId);
      for (const file of walkTrashFiles(dir)) {
        trashFiles.push(file);
        trashBytes += file.size;
        entries.push({
          name: `trash/${entry.trashId}/${file.rel}`,
          data: fs.readFileSync(path.join(dir, file.rel)),
          mtime: file.mtime,
        });
      }
    }
  }
  const now = Date.now();
  const manifest = {
    format: BACKUP_FORMAT,
    createdAt: now,
    pluginVersion: PLUGIN_VERSION,
    dshVersion: detectHostVersion(),
    contents: {
      settings: true,
      trash: { count: trash.length, size: trashBytes },
      notifications: { count: includeNotifications ? notifications.length : 0 },
      plugins: { count: plugins.length },
    },
  };
  entries.unshift({ name: 'manifest.json', data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'), mtime: now });
  entries.splice(1, 0, { name: 'state.json', data: Buffer.from(`${JSON.stringify(state, null, 2)}\n`, 'utf8'), mtime: now });
  if (includeNotifications) entries.push({ name: 'notifications.json', data: Buffer.from(JSON.stringify(notifications), 'utf8'), mtime: now });
  if (includePlugins) entries.push({ name: 'plugins.json', data: Buffer.from(JSON.stringify(plugins), 'utf8'), mtime: now });
  fs.mkdirSync(backupDir(), { recursive: true });
  const requestedName = typeof payload?.name === 'string' ? payload.name.trim() : '';
  const name = /^dsh-keeper-backup-[A-Za-z0-9_.-]+\.tar\.gz$/.test(requestedName) ? requestedName : backupFileName(new Date(now));
  const dir = typeof payload?.dir === 'string' && payload.dir.trim() ? path.resolve(payload.dir.trim()) : backupDir();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  const gz = zlib.gzipSync(tarPack(entries), { level: 9 });
  fs.writeFileSync(file, gz);
  return { ok: true, name, path: file, size: gz.length, manifest, plugins, trash: manifest.contents.trash };
}
export async function backupInspect(ctx, payload) {
  const archive = readBackupArchive(payload);
  const { entries, map, manifest } = archive;
  const plugins = JSON.parse(map.get('plugins.json')?.toString('utf8') ?? '[]');
  const notifications = JSON.parse(map.get('notifications.json')?.toString('utf8') ?? '[]');
  const inventory = await readPluginInventory(ctx);
  const installed = new Map<string, any>(inventoryItemsOf(inventory).map((item) => [item.moduleName, item]));
  const pluginStatus = (Array.isArray(plugins) ? plugins : []).map((item) => {
    const current = installed.get(item.name);
    return {
      ...item,
      installed: Boolean(current),
      currentVersion: typeof current?.version === 'string' ? current.version : '',
      currentEnabled: current?.enabled === true,
    };
  });
  return {
    name: path.basename(archive.file),
    source: archive.file,
    size: fs.statSync(archive.file).size,
    manifest,
    plugins: pluginStatus,
    notificationCount: Array.isArray(notifications) ? notifications.length : 0,
    entryCount: entries.length,
  };
}
export async function backupRestore(ctx, payload) {
  const { map, manifest } = readBackupArchive(payload);
  const state = JSON.parse(map.get('state.json')?.toString('utf8') ?? 'null');
  const notifications = JSON.parse(map.get('notifications.json')?.toString('utf8') ?? '[]');
  const plugins = JSON.parse(map.get('plugins.json')?.toString('utf8') ?? '[]');
  const conflict = payload?.conflict === 'overwrite' || payload?.conflict === 'rename' ? payload.conflict : 'skip';
  const result = {
    ok: true,
    manifest,
    settings: false,
    trash: { added: 0, skipped: 0, overwritten: 0, renamed: 0 },
    notifications: [],
    plugins: [],
    errors: [],
  };
  const step = typeof payload?.step === 'string' ? payload.step : '';
  const want = (name) => !step || step === name;
  if (want('settings') && payload?.settings !== false) {
    if (!state || typeof state !== 'object') throw fail('BAD_BACKUP', 'Backup state is missing');
    writeState(state);
    result.settings = true;
  }
  if (want('trash') && payload?.trash !== false) {
    const groups = new Map();
    for (const entry of map.keys()) {
      if (!entry.startsWith('trash/')) continue;
      const rest = entry.slice('trash/'.length);
      const slash = rest.indexOf('/');
      if (slash <= 0) continue;
      const id = rest.slice(0, slash);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push({ rel: rest.slice(slash + 1), entry });
    }
    for (const [id, files] of groups) {
      let trashId;
      try {
        trashId = sanitizeTrashId(id);
      } catch {
        result.errors.push({ id, message: 'invalid trash id' });
        continue;
      }
      let target = path.join(trashRoot(), trashId);
      const exists = fs.existsSync(target);
      if (exists && conflict === 'skip') {
        result.trash.skipped += 1;
        continue;
      }
      if (exists && conflict === 'rename') {
        let suffix = 1;
        let candidate = `${trashId}-restored`;
        while (fs.existsSync(path.join(trashRoot(), candidate))) {
          suffix += 1;
          candidate = `${trashId}-restored-${suffix}`;
        }
        trashId = candidate;
        target = path.join(trashRoot(), trashId);
        result.trash.renamed += 1;
      } else if (exists && conflict === 'overwrite') {
        fs.rmSync(target, { recursive: true, force: true });
        result.trash.overwritten += 1;
      } else {
        result.trash.added += 1;
      }
      fs.mkdirSync(target, { recursive: true });
      for (const file of files) {
        const dest = path.resolve(target, file.rel);
        if (!dest.startsWith(path.resolve(target) + path.sep)) {
          result.errors.push({ id: trashId, message: `invalid path ${file.rel}` });
          continue;
        }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, map.get(file.entry));
      }
    }
  }
  if (want('notifications') && payload?.notifications !== false) {
    result.notifications = Array.isArray(notifications) ? notifications : [];
  }
  if (want('plugins') && payload?.plugins !== false) {
    const list = Array.isArray(plugins) ? plugins : [];
    const inventory = await readPluginInventory(ctx);
    const installed = new Map<string, any>(inventoryItemsOf(inventory).map((item) => [item.moduleName, item]));
    result.plugins = list.map((item) => {
      const current = installed.get(item.name);
      return {
        ...item,
        installed: Boolean(current),
        currentVersion: typeof current?.version === 'string' ? current.version : '',
        currentEnabled: current?.enabled === true,
      };
    });
  }
  return result;
}
export async function installPluginForRestore(ctx, payload) {
  const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
  const version = typeof payload?.version === 'string' ? payload.version.trim() : '';
  if (!name || !/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(name)) throw fail('BAD_PLUGIN_NAME', 'Invalid plugin package name');
  const manager = ctx.get('pluginManager');
  if (!manager || typeof manager.installBundle !== 'function') throw fail('PLUGIN_MANAGER_UNAVAILABLE', '正在运行的 DSH 没有提供插件安装服务');
  const spec = version ? `${name}@${version}` : name;
  const result = await manager.installBundle(spec, { enabled: payload?.enabled !== false });
  const failed = result?.application === 'failed' || result?.application === 'cancelled';
  return { ok: !failed, spec, result };
}
