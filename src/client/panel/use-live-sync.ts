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

export function useLiveSync(deps) {
  const { bridge, getSessions, bootJsonRef, setBoot, setHidden, setLoadError, reloadKey } = deps;

  React.useEffect(() => {
    let alive = true;
    let pollTimer = null;
    let loadTimer = null;
    let detailTimer = null;
    let unsubscribe = null;
    let live = false;
    let latestSnapshot = null;
    const detailAt = new Map();
    const detailQueue = new Set();

    // 拉一次完整快照；只有内容真的变了才写入，空闲页面不允许每个 tick 重绘
    const load = async () => {
      try {
        const value = await loadBootstrap(bridge, { force: true });
        if (!alive) return;
        const json = JSON.stringify(value);
        if (json !== bootJsonRef.current) {
          bootJsonRef.current = json;
          setBoot(value);
          setHidden(new Set(value?.state?.hiddenPanels ?? []));
        }
        setLoadError(null);
        return value;
      } catch (error) {
        if (alive) setLoadError(error?.message || String(error));
        return null;
      }
    };

    // 取宿主会话目录句柄，能力不全时返回 null 走轮询
    const readCatalog = () => {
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
    const applyCatalog = (snapshot) => {
      if (!snapshot || !snapshot.byId) return;
      setBoot((prev) => {
        if (!prev) return prev;
        let changed = false;
        const workspaces = (prev.workspaces || []).map((workspace) => {
          let sessionsChanged = false;
          const sessions = (workspace.sessions || []).map((session) => {
            const summary = snapshot.byId[session.id];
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
    const applyDetails = (rows) => {
      if (!Array.isArray(rows) || rows.length === 0) return;
      const byId = new Map();
      for (const row of rows) {
        if (row && typeof row.id === 'string') byId.set(row.id, row);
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
    const queueDetail = (id, running) => {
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
      const previousIds = new Set<string>(previous.ids);
      const ids = new Set<string>(snapshot.ids);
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
    const startPolling = (interval) => {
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
      if (unsubscribe) {
        try {
          unsubscribe();
        } catch (error) {
          /* dispose is best effort */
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
