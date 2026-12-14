/**
 * 另存文件：优先 File System Access API，回退 a[download]。
 */

/**
 * 仅做类型层面的转换，运行时原样返回。
 *
 * 宿主解码 zstd 后给的是普通 ArrayBuffer 视图，但 DOM 的 BlobPart 只接受
 * ArrayBuffer 视图、不认 SharedArrayBuffer 视图，签名上过不去；这里不断言
 * 成 any，只声明「按 BlobPart 使用」，行为与迁移前一致。
 */
function asBlobPart(view: Uint8Array): BlobPart {
  return view as unknown as BlobPart;
}

export function makeStyles(bridge) {
  return {
    async download(fileName, content, mime) {
      const name = fileName || 'session';
      const type = mime || 'application/octet-stream';
      if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
        try {
          const handle = await window.showSaveFilePicker({ suggestedName: name });
          const writable = await handle.createWritable();
          if (content instanceof Blob) await writable.write(content);
          else if (content instanceof Uint8Array) await writable.write(new Blob([asBlobPart(content)], { type }));
          else await writable.write(new Blob([String(content)], { type }));
          await writable.close();
          return true;
        } catch (error) {
          if (error && error.name === 'AbortError') return false;
        }
      }
      const blob = new Blob([content], { type });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      anchor.rel = 'noopener';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return true;
    },
  };
}
