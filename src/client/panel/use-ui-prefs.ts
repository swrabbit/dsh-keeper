/**
 * UI 偏好落盘：排序方式、展开的路径、折叠的分组、会话状态筛选。
 *
 * 四项各自一个 effect，只写本地存储，不改宿主状态。
 */
import { React } from '../core/react.js';
import { writeUiPrefs } from '../state/prefs.js';

/** 四项偏好：排序方式、展开路径、折叠分组与会话状态筛选。 */
export interface UiPrefsSyncProps {
  sort: string;
  visiblePaths: Set<string>;
  collapsedGroups: Set<string>;
  sessionStatusFilter: string | number;
}

/** 四项偏好各挂一个 effect，只写本地存储，不动宿主状态。 */
export function useUiPrefsSync({ sort, visiblePaths, collapsedGroups, sessionStatusFilter }: UiPrefsSyncProps) {
  React.useEffect(() => {
    writeUiPrefs({ sort });
  }, [sort]);
  React.useEffect(() => {
    writeUiPrefs({ visiblePaths: [...visiblePaths] });
  }, [visiblePaths]);
  React.useEffect(() => {
    writeUiPrefs({ collapsedGroups: [...collapsedGroups] });
  }, [collapsedGroups]);
  React.useEffect(() => {
    writeUiPrefs({ sessionStatusFilter });
  }, [sessionStatusFilter]);
}
