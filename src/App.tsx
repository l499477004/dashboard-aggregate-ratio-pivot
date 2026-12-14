import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import type { ICategory, IData, IDataRange } from '@lark-base-open/js-sdk';
import { resolveHost } from './lib/host';
import { LIGHT_THEME, mockControls } from './lib/mock';
import { buildDefaultConfig } from './lib/config';
import { computePivot, computeTable } from './lib/table';
import type { HostApi, HostTheme, PluginConfig, PluginState, TableMeta } from './lib/types';
import { MetricTable } from './components/MetricTable';
import { PivotTable } from './components/PivotTable';
import { ConfigPanel } from './components/ConfigPanel';
import { DevBar } from './components/DevBar';
import './styles.css';

export default function App() {
  const [api, setApi] = useState<HostApi | null>(null);
  const [state, setState] = useState<PluginState>('View');
  const [theme, setTheme] = useState<HostTheme>(LIGHT_THEME);
  const [config, setConfig] = useState<PluginConfig | null>(null);
  const [tables, setTables] = useState<TableMeta[]>([]);
  const [categories, setCategories] = useState<ICategory[]>([]);
  const [ranges, setRanges] = useState<IDataRange[]>([]);
  const [data, setData] = useState<IData>([]);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const isConfigState = state === 'Create' || state === 'Config';

  /* 先确认跑在飞书里还是本地预览 */
  useEffect(() => {
    let alive = true;
    resolveHost().then(next => {
      if (!alive) return;
      setState(next.state);
      setApi(next);
    });
    return () => {
      alive = false;
    };
  }, []);

  /* 主题：先取一次，再订阅变更 */
  useEffect(() => {
    if (!api) return;
    let alive = true;
    api.getTheme().then(next => {
      if (alive) setTheme(next);
    });
    const off = api.onThemeChange(next => setTheme(next));
    return () => {
      alive = false;
      off();
    };
  }, [api]);

  /* 初始化：表列表 + 已有配置（没有就生成默认配置） */
  useEffect(() => {
    if (!api) return;
    let alive = true;

    async function init() {
      setReady(false);
      const list = await api!.getTableList();
      if (!alive) return;
      setTables(list);

      let next = await api!.getConfig();
      if (!next && list[0]) {
        const cats = await api!.getCategories(list[0].id);
        next = buildDefaultConfig(list[0].id, cats);
      }
      if (!alive) return;

      if (!next) {
        setConfig(null);
        setReady(true);
        return;
      }

      setConfig(next);
      const [cats, rng] = await Promise.all([
        api!.getCategories(next.tableId),
        api!.getTableDataRange(next.tableId),
      ]);
      if (!alive) return;
      setCategories(cats);
      setRanges(rng);
      setReady(true);
    }

    init();
    return () => {
      alive = false;
    };
  }, [api, state]);

  /* 配置态：跟随配置变化实时预览；切片器变化也要同步刷新 */
  useEffect(() => {
    if (!api || !config || !isConfigState) return;
    let alive = true;
    api.getPreviewData(config).then(next => {
      if (alive) setData(next);
    });
    const off = api.onDataChange(next => setData(next));
    return () => {
      alive = false;
      off();
    };
  }, [api, config, isConfigState]);

  /* 展示态：数据由宿主算好后推过来，首帧画完要告诉宿主已渲染 */
  useEffect(() => {
    if (!api || isConfigState) return;
    let alive = true;
    api.getData().then(next => {
      if (!alive) return;
      setData(next);
      api.setRendered();
    });
    const off = api.onDataChange(next => setData(next));
    return () => {
      alive = false;
      off();
    };
  }, [api, isConfigState]);

  /* 全屏时容器有底色，去掉才能和仪表盘背景融合 */
  useEffect(() => {
    if (state !== 'FullScreen' || !api) return;
    const nodes = [document.documentElement, document.body];
    nodes.forEach(node => node.classList.add('fullscreen-transparent'));
    api.setRendered();
    return () => nodes.forEach(node => node.classList.remove('fullscreen-transparent'));
  }, [api, state]);

  /* Mock 模式下状态切换要同步回 React */
  useEffect(() => {
    if (!api?.isMock) return;
    return mockControls.subscribe(() => setState(mockControls.state));
  }, [api]);

  const patchConfig = useCallback((patch: Partial<PluginConfig>) => {
    setConfig(prev => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const handleTableChange = useCallback(
    async (tableId: string) => {
      if (!api) return;
      const [cats, rng] = await Promise.all([api.getCategories(tableId), api.getTableDataRange(tableId)]);
      setCategories(cats);
      setRanges(rng);
      setConfig(prev => {
        const base = buildDefaultConfig(tableId, cats);
        if (!prev) return base;
        // 换表只重置数据源相关字段，展示样式保留
        return {
          ...base,
          title: prev.title,
          layout: prev.layout,
          decimals: prev.decimals,
          ratioDecimals: prev.ratioDecimals,
          unit: prev.unit,
          showBar: prev.showBar,
          showTotal: prev.showTotal,
          sortByRatio: prev.sortByRatio,
          negativeRed: prev.negativeRed,
          accent: prev.accent,
        };
      });
    },
    [api],
  );

  const handleSave = useCallback(async () => {
    if (!api || !config) return;
    setSaving(true);
    try {
      await api.saveConfig(config);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
    } finally {
      setSaving(false);
    }
  }, [api, config]);

  const fieldNameOf = useCallback(
    (fieldId: string) => categories.find(field => field.fieldId === fieldId)?.fieldName ?? fieldId,
    [categories],
  );

  const tableResult = useMemo(
    () => (config && config.layout === 'vertical' ? computeTable(config, data, fieldNameOf) : null),
    [config, data, fieldNameOf],
  );

  const pivotResult = useMemo(
    () => (config && config.layout === 'horizontal' ? computePivot(config, data, fieldNameOf) : null),
    [config, data, fieldNameOf],
  );

  const accent = config?.accent ?? '#3370FF';

  if (!api) {
    return (
      <div className="app theme-light">
        <main className="stage">
          <div className="placeholder">正在连接多维表格…</div>
        </main>
      </div>
    );
  }

  return (
    <div
      className={`app ${theme.dark ? 'theme-dark' : 'theme-light'} ${isConfigState ? 'app-config' : ''}`}
      style={
        {
          '--accent': accent,
          '--text': theme.textColor,
          '--sub': theme.subTextColor,
          '--bg': theme.bgColor,
        } as CSSProperties
      }
    >
      <main className="stage">
        {!ready ? (
          <div className="placeholder">正在读取数据…</div>
        ) : !config ? (
          <div className="placeholder">还没有配置数据源，请在右侧完成设置。</div>
        ) : config.layout === 'horizontal' && pivotResult ? (
          <PivotTable
            config={config}
            result={pivotResult}
            groupLabel={fieldNameOf(config.groupFieldId) || '行'}
            displayLabels={config.displayFieldIds.map(fieldNameOf)}
          />
        ) : tableResult ? (
          <MetricTable config={config} result={tableResult} />
        ) : (
          <div className="placeholder">正在计算…</div>
        )}
      </main>

      {isConfigState && (
        <ConfigPanel
          config={config}
          tables={tables}
          categories={categories}
          ranges={ranges}
          saving={saving}
          saved={saved}
          onPatch={patchConfig}
          onTableChange={handleTableChange}
          onSave={handleSave}
        />
      )}

      {api.isMock && <DevBar />}
    </div>
  );
}
