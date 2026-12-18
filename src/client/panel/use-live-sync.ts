/**
 * 会话目录实时同步：优先订阅宿主会话目录，缺失时退回可见轮询。
 *
 * DSH 客户端已经持有会话目录，所以无需每 8 秒重跑整包 bootstrap：
 * 订阅目录后立即补丁 running/title，只对发生变化的行向宿主索要昂贵的
 * 单会话详情（体积、消息数）；慢速 reconcile 兜住漏事件的情况，没有
 * 目录能力的部署仍走原来的可见轮询。
 */
import { React } from '../core/react.js';
import { loadBootstrap } from '../state/bridge.js';
import { asRecord } from '../core/format.js';
import type { Bootstrap } from '../../types/api-types.js';

/** 目录快照：ids 与 byId 两个字段是结构判定的依据，行内字段只读 running/title/updatedAt。 */
export interface SessionCatalogSnapshot {
  ids?: unknown[];
  byId?: Record<string, { running?: unknown; title?: unknown; updatedAt?: unknown }>;
}

/** 宿主会话目录句柄；能力不全时不返回。 */
export interface SessionCatalogHandle {
  getSnapshot(): SessionCatalogSnapshot;
  subscribe(handler: () => void): () => void;
}

/** 实时同步入参：bridge 与各 setter 由外壳注入。 */
export interface LiveSyncDeps {
  bridge: { api(method: string, payload?: unknown): Promise<any> };
  getSessions?: () => { list?: SessionCatalogHandle | null } | null;
  bootJsonRef: { current: string | null };
  setBoot: (value: Bootstrap | ((prev: Bootstrap | null) => Bootstrap | null)) => void;
  setHidden: (value: Set<string>) => void;
  setLoadError: (value: string | null) => void;
  reloadKey: number;
  /**
   * 软重载出口：外壳的 refresh 从这里拿当前的 load。
   * 有它就不必递增 reloadKey 重建订阅，避免整屏重绘。
   */
  reloadRef?: { current: (() => void) | null };
}

/** 订阅宿主会话目录并按变化打补丁，只对被改动的行取会话详情；没有目录能力时退回可见轮询。 */
export function useLiveSync(deps: LiveSyncDeps) {
  const { bridge, getSessions, bootJsonRef, setBoot, setHidden, setLoadError, reloadKey, reloadRef } = deps;

  React.useEffect(() => {
    let alive = true;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let loadTimer: ReturnType<typeof setTimeout> | null = null;
    let detailTimer: ReturnType<typeof setTimeout> | null = null;
    let unsubscribe: (() => void) | null = null;
    let live = false;
    let latestSnapshot: SessionCatalogSnapshot | null = null;
    const detailAt = new Map<string, number>();
    const detailQueue = new Set<string>();
    /** 快照请求序号：只让最新一次 load 的结果落地，迟到的旧快照直接丢弃。 */
    let loadSeq = 0;

    // 拉一次完整快照；只有内容真的变了才写入，空闲页面不允许每个 tick 重绘
    const load = async () => {
      const seq = ++loadSeq;
      try {
        const value = await loadBootstrap(bridge, { force: true });
        if (!alive || seq !== loadSeq) return null;
        const json = JSON.stringify(value);
        if (json !== bootJsonRef.current) {
          bootJsonRef.current = json;
          setBoot(value);
          setHidden(new Set(value?.state?.hiddenPanels ?? []));
        }
        setLoadError(null);
        return value;
      } catch (error) {
        if (alive && seq === loadSeq) setLoadError(String(asRecord(error).message ?? '') || String(error));
        return null;
      }
    };

    // 外壳的 refresh 复用这次订阅里的 load：订阅不重建，列表不整屏重绘
    const softLoad = () => {
      void load();
    };
    if (reloadRef) reloadRef.current = softLoad;

    // 取宿主会话目录句柄，能力不全时返回 null 走轮询
    const readCatalog = (): SessionCatalogHandle | null => {
      try {
        const sessions = typeof getSessions === 'function' ? getSessions() : null;
        const list = sessions && sessions.list;
        if (!list || typeof list.getSnapshot !== 'function' || typeof list.subscribe !== 'function') return null;
        return list;
      } catch (error) {
        return null;
      }
    };

    // 目录里的 running/title 直接打到现有快照上，不触发整包重载
    const applyCatalog = (snapshot: SessionCatalogSnapshot | null) => {
      if (!snapshot || !snapshot.byId) return;
      const catalog = snapshot.byId;
      setBoot((prev) => {
        if (!prev) return prev;
        let changed = false;
        const workspaces = (prev.workspaces || []).map((workspace) => {
          let sessionsChanged = false;
          const sessions = (workspace.sessions || []).map((session) => {
            const summary = catalog[session.id];
            if (!summary) return session;
            const running = Boolean(summary.running);
            const title = typeof summary.title === 'string' && summary.title ? summary.title : session.title;
            if (running === session.running && title === session.title) return session;
            sessionsChanged = true;
            changed = true;
            return { ...session, running, title };
          });
          return sessionsChanged ? { ...workspace, sessions } : workspace;
        });
        return changed ? { ...prev, workspaces } : prev;
      });
    };

    // 把批量取回的单会话详情合并进快照，running 以最新目录为准
    const applyDetails = (rows: unknown) => {
      if (!Array.isArray(rows) || rows.length === 0) return;
      const byId = new Map<string, Record<string, unknown>>();
      for (const row of rows) {
        const item = asRecord(row);
        if (item && typeof item.id === 'string') byId.set(item.id, item);
      }
      if (byId.size === 0) return;
      setBoot((prev) => {
        if (!prev) return prev;
        let changed = false;
        const workspaces = (prev.workspaces || []).map((workspace) => {
          let sessionsChanged = false;
          const sessions = (workspace.sessions || []).map((session) => {
            const detail = byId.get(session.id);
            if (!detail) return session;
            const summary = latestSnapshot && latestSnapshot.byId ? latestSnapshot.byId[session.id] : null;
            sessionsChanged = true;
            changed = true;
            return {
              ...session,
              ...detail,
              running: summary ? Boolean(summary.running) : Boolean(detail.running),
            };
          });
          return sessionsChanged ? { ...workspace, sessions } : workspace;
        });
        if (!changed) return prev;
        const next = { ...prev, workspaces };
        bootJsonRef.current = JSON.stringify(next);
        return next;
      });
    };

    // 合并 700ms 内的详情请求，一次批量取回
    const flushDetails = () => {
      detailTimer = null;
      const ids = [...detailQueue];
      detailQueue.clear();
      if (!alive || ids.length === 0) return;
      void (async () => {
        try {
          const value = await bridge.api('sessionDetails', { sessionIds: ids });
          if (!alive) return;
          applyDetails(value?.sessions ?? []);
          const now = Date.now();
          for (const id of ids) detailAt.set(id, now);
        } catch (error) {
          // 详情刷新是尽力而为，reconcile 兜底时会重试
        }
      })();
    };

    // 节流：运行中的会话变化频繁，15s 足够保持体积与消息数新鲜，不必按事件重读日志
    const queueDetail = (id: string, running: boolean) => {
      const now = Date.now();
      const last = detailAt.get(id) || 0;
      if (now - last < (running ? 15000 : 2000)) return;
      detailAt.set(id, now);
      detailQueue.add(id);
      if (!detailTimer) detailTimer = setTimeout(flushDetails, 700);
    };

    // 合并 1.2s 内的重载请求
    const scheduleLoad = () => {
      if (loadTimer) return;
      loadTimer = setTimeout(() => {
        loadTimer = null;
        void load();
      }, 1200);
    };

    // 目录事件：新增/删除走整包重载，行内变化直接打补丁
    const handleCatalog = () => {
      if (!alive) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const list = readCatalog();
      if (!list) return;
      const snapshot = list.getSnapshot();
      const previous = latestSnapshot;
      latestSnapshot = snapshot;
      if (!snapshot || !Array.isArray(snapshot.ids) || !snapshot.byId) return;
      if (!previous || !Array.isArray(previous.ids) || !previous.byId) {
        scheduleLoad();
        return;
      }
      const previousIds = new Set<string>(previous.ids as string[]);
      const ids = new Set<string>(snapshot.ids as string[]);
      let structural = ids.size !== previousIds.size;
      if (!structural) {
        for (const id of ids) {
          if (!previousIds.has(id)) {
            structural = true;
            break;
          }
        }
      }
      if (structural) {
        scheduleLoad();
        return;
      }
      let rowChanged = false;
      for (const id of ids) {
        const before = previous.byId[id];
        const now = snapshot.byId[id];
        if (!now) continue;
        if (!before || before.running !== now.running) {
          rowChanged = true;
          queueDetail(id, Boolean(now.running));
        } else if (before.updatedAt !== now.updatedAt || before.title !== now.title) {
          queueDetail(id, Boolean(now.running));
        }
      }
      if (rowChanged) applyCatalog(snapshot);
    };

    // 兜底轮询：有目录时 5 分钟一次，没有目录时退回 60 秒可见轮询
    const startPolling = (interval: number) => {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        if (!live && tryLive()) startPolling(300000);
        void load();
      }, interval);
    };

    // 尝试切到目录订阅，失败时保持轮询
    const tryLive = () => {
      const list = readCatalog();
      if (!list) return false;
      try {
        latestSnapshot = list.getSnapshot();
        unsubscribe = list.subscribe(handleCatalog);
      } catch (error) {
        unsubscribe = null;
        return false;
      }
      live = true;
      return true;
    };

    if (tryLive()) startPolling(300000);
    else startPolling(60000);
    void load();

    // 标签页重新可见时补一次订阅检查与快照
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!live) tryLive();
      const list = readCatalog();
      if (list) latestSnapshot = list.getSnapshot();
      void load();
    };
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', onVisibility);
    }

    return () => {
      alive = false;
      if (reloadRef && reloadRef.current === softLoad) reloadRef.current = null;
      if (unsubscribe) {
        try {
          unsubscribe();
        } catch (error) {
          /* 销毁只作尽力处理 */
        }
      }
      if (pollTimer) clearInterval(pollTimer);
      if (loadTimer) clearTimeout(loadTimer);
      if (detailTimer) clearTimeout(detailTimer);
      if (typeof document !== 'undefined' && document.removeEventListener) {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [reloadKey]);
}
