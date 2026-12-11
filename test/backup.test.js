import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { loadBackup } from './helpers.js';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-keeper-backup-'));
}

function gzip(data) {
  return zlib.gzipSync(Buffer.from(data));
}

test('tar pack/unpack roundtrip keeps names and contents', () => {
  const backup = loadBackup(tempDir());
  const longName = `${'inner/'.repeat(18)}notes.txt`;
  const entries = [
    { name: 'manifest.json', data: Buffer.from('{"format":1}'), mtime: 1700000000000 },
    { name: 'trash/one/.dsh-keeper-trash.json', data: Buffer.from('{"id":"one"}'), mtime: 1700000000000 },
    { name: longName, data: Buffer.from('long path payload'), mtime: 1700000000000 },
  ];
  const unpacked = backup.tarUnpack(backup.tarPack(entries));
  assert.equal(unpacked.length, entries.length);
  for (let i = 0; i < entries.length; i += 1) {
    assert.equal(unpacked[i].name, entries[i].name);
    assert.deepEqual(unpacked[i].data, entries[i].data);
  }
});

test('readBackupArchive accepts a valid manifest and rejects bad archives', () => {
  const dir = tempDir();
  const backup = loadBackup(dir);
  const validFile = path.join(dir, 'valid.tar.gz');
  const manifest = { format: 1, createdAt: 1, pluginVersion: '0.3.0' };
  fs.writeFileSync(
    validFile,
    zlib.gzipSync(
      backup.tarPack([{ name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest)), mtime: 1 }]),
    ),
  );
  const archive = backup.readBackupArchive({ path: validFile });
  assert.equal(archive.manifest.format, 1);
  assert.equal(archive.manifest.pluginVersion, '0.3.0');

  const missingFile = path.join(dir, 'missing.tar.gz');
  fs.writeFileSync(missingFile, gzip(backup.tarPack([{ name: 'state.json', data: Buffer.from('{}'), mtime: 1 }])));
  assert.throws(() => backup.readBackupArchive({ path: missingFile }), /manifest/);

  const unsupportedFile = path.join(dir, 'unsupported.tar.gz');
  fs.writeFileSync(
    unsupportedFile,
    gzip(backup.tarPack([{ name: 'manifest.json', data: Buffer.from('{"format":9}'), mtime: 1 }])),
  );
  assert.throws(() => backup.readBackupArchive({ path: unsupportedFile }), /manifest/);

  const corruptFile = path.join(dir, 'corrupt.tar.gz');
  fs.writeFileSync(corruptFile, Buffer.from('not a gzip file'));
  assert.throws(() => backup.readBackupArchive({ path: corruptFile }));
});

test('backupImport dedupes names and validates the payload', async () => {
  const dir = tempDir();
  const backup = loadBackup(dir);
  const data = zlib.gzipSync(Buffer.from('payload')).toString('base64');
  const first = await backup.backupImport(null, { name: 'dsh-keeper-backup-test.tar.gz', data });
  assert.equal(first.name, 'dsh-keeper-backup-test.tar.gz');
  assert.ok(fs.existsSync(path.join(dir, 'backups', first.name)));

  const second = await backup.backupImport(null, { name: 'dsh-keeper-backup-test.tar.gz', data });
  assert.equal(second.name, 'dsh-keeper-backup-test-1.tar.gz');
  assert.ok(fs.existsSync(path.join(dir, 'backups', second.name)));

  await assert.rejects(
    backup.backupImport(null, { name: 'bad.tar.gz', data: Buffer.from('hello').toString('base64') }),
    /gzip/,
  );
  await assert.rejects(backup.backupImport(null, { name: 'bad.tar.gz', data: '' }), /Empty/);
});

test('backupPathOf rejects traversal and non-backup names', () => {
  const dir = tempDir();
  const backup = loadBackup(dir);
  assert.throws(() => backup.backupPathOf('../evil.tar.gz'), /Invalid backup file name/);
  assert.throws(() => backup.backupPathOf('evil.tar.gz'), /Invalid backup file name/);
  const name = 'dsh-keeper-backup-2026-01-01_010203.tar.gz';
  assert.equal(backup.backupPathOf(name), path.join(dir, 'backups', name));
});

test('isBackupPlugin only accepts third-party, removable, non-local plugins', () => {
  const backup = loadBackup(tempDir());
  assert.equal(backup.isBackupPlugin({ moduleName: 'demo-plugin', official: false, removable: true, source: 'registry' }), true);
  assert.equal(backup.isBackupPlugin({ moduleName: 'demo-plugin', official: true }), false);
  assert.equal(backup.isBackupPlugin({ moduleName: 'demo-plugin', removable: false }), false);
  assert.equal(backup.isBackupPlugin({ moduleName: 'demo-plugin', source: 'local' }), false);
  assert.equal(backup.isBackupPlugin({ moduleName: '@deepseek-ai/demo' }), false);
  assert.equal(backup.isBackupPlugin({}), false);
  assert.deepEqual(backup.inventoryItemsOf({ items: [{ name: 'a' }] }), [{ name: 'a' }]);
  assert.deepEqual(backup.inventoryItemsOf(null), []);
});
