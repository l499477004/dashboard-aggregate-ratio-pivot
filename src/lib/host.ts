import {
  DashboardState,
  bitable,
  dashboard,
  type ICategory,
  type IData,
  type IDataRange,
  type IDashboardTheme,
} from '@lark-base-open/js-sdk';
import type { HostApi, HostTheme, PluginConfig, PluginState, TableMeta } from './types';
import { buildCondition, parseCustomConfig, serializeConfig } from './config';
import { mockHost, LIGHT_THEME } from './mock';

const STATE_MAP: Record<string, PluginState> = {
  [DashboardState.Create]: 'Create',
  [DashboardState.Config]: 'Config',
  [DashboardState.View]: 'View',
  [DashboardState.FullScreen]: 'FullScreen',
};

/** 宿主里 state 一定有值；浏览器里读不到或抛错就当本地预览 */
function readHostState(): PluginState | null {
  try {
    const state = dashboard.state;
    return state ? STATE_MAP[state] ?? null : null;
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('host-probe-timeout')), ms);
    promise.then(
      value => {
        window.clearTimeout(timer);
        resolve(value);
      },
      error => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function toHostTheme(theme: IDashboardTheme): HostTheme {
  const dark = String(theme.theme).toUpperCase() === 'DARK';
  return {
    dark,
    bgColor: theme.chartBgColor || (dark ? '#1c1f23' : '#ffffff'),
    textColor: theme.labelColorTokenList?.[0] ?? (dark ? '#e8eaed' : '#1f2329'),
    subTextColor: dark ? '#9aa0a6' : '#646a73',
    palette: theme.themePalette?.length ? theme.themePalette : LIGHT_THEME.palette,
  };
}

class SdkHost implements HostApi {
  readonly isMock = false;

  readonly state: PluginState;

  /** 数据范围缓存，构建 dataCondition 时要用 viewName */
  private rangeCache = new Map<string, IDataRange[]>();

  constructor(state: PluginState) {
    this.state = state;
  }

  async getTableList(): Promise<TableMeta[]> {
    const tables = await bitable.base.getTableList();
    return Promise.all(tables.map(async table => ({ id: table.id, name: await table.getName() })));
  }

  async getCategories(tableId: string): Promise<ICategory[]> {
    return dashboard.getCategories(tableId);
  }

  async getTableDataRange(tableId: string): Promise<IDataRange[]> {
    const ranges = await dashboard.getTableDataRange(tableId);
    this.rangeCache.set(tableId, ranges);
    return ranges;
  }

  async getConfig(): Promise<PluginConfig | null> {
    const config = await dashboard.getConfig();
    return parseCustomConfig(config.customConfig);
  }

  async saveConfig(config: PluginConfig): Promise<boolean> {
    const condition = buildCondition(config, await this.rangesOf(config.tableId));
    return dashboard.saveConfig({
      dataConditions: [condition],
      customConfig: serializeConfig(config),
    });
  }

  async getPreviewData(config: PluginConfig): Promise<IData> {
    const ranges = await this.rangesOf(config.tableId);
    try {
      return await dashboard.getPreviewData(buildCondition(config, ranges));
    } catch (error) {
      // 仪表盘分组维度有上限，超了会被宿主拒绝；逐级砍掉展示列再试
      for (const count of [1, 0]) {
        if (config.displayFieldIds.length <= count) continue;
        try {
          const fallback = { ...config, displayFieldIds: config.displayFieldIds.slice(0, count) };
          return await dashboard.getPreviewData(buildCondition(fallback, ranges));
        } catch {
          // 继续降级
        }
      }
      throw error;
    }
  }

  async getData(): Promise<IData> {
    return dashboard.getData();
  }

  async setRendered(): Promise<boolean> {
    return dashboard.setRendered();
  }

  async getTheme(): Promise<HostTheme> {
    return toHostTheme(await dashboard.getTheme());
  }

  onDataChange(cb: (data: IData) => void): () => void {
    return dashboard.onDataChange(({ data }) => cb(data));
  }

  onConfigChange(cb: (config: PluginConfig | null) => void): () => void {
    return dashboard.onConfigChange(({ data }) => cb(parseCustomConfig(data.customConfig)));
  }

  onThemeChange(cb: (theme: HostTheme) => void): () => void {
    return dashboard.onThemeChange(({ data }) => cb(toHostTheme(data)));
  }

  private async rangesOf(tableId: string): Promise<IDataRange[]> {
    const cached = this.rangeCache.get(tableId);
    if (cached) return cached;
    return this.getTableDataRange(tableId);
  }
}

let resolved: HostApi | null = null;
let pending: Promise<HostApi> | null = null;

/**
 * 判断当前是不是真的跑在飞书仪表盘里。
 * 三层兜底：显式 ?mock= → 直接本地预览；不在 iframe 里 → 一定不是插件宿主；
 * 其余情况拿一次表列表做探针，探针超时也退回本地预览。
 */
export function resolveHost(): Promise<HostApi> {
  if (resolved) return Promise.resolve(resolved);
  if (pending) return pending;

  pending = (async () => {
    const forcedMock = new URLSearchParams(window.location.search).has('mock');
    const inFrame = window.self !== window.top;
    const state = forcedMock ? null : readHostState();

    if (state && inFrame) {
      try {
        await withTimeout(bitable.base.getTableList(), 1500);
        resolved = new SdkHost(state);
        return resolved;
      } catch {
        // 探针失败，按本地预览处理
      }
    }
    resolved = mockHost;
    return resolved;
  })();

  return pending;
}
