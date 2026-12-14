import type { IData, IDataItem } from '@lark-base-open/js-sdk';
import type { PluginConfig, RollupKey, RowConfig } from './types';

export interface MetricRef {
  fieldId: string;
  rollup: RollupKey;
}

/** 把所有行用到的字段摊平成 series 列表，同一个字段只算一次 */
export function collectMetrics(rows: RowConfig[], rollup: RollupKey): MetricRef[] {
  const seen = new Set<string>();
  const metrics: MetricRef[] = [];

  const push = (fieldId: string | undefined) => {
    if (!fieldId) return;
    const key = `${fieldId}|${rollup}`;
    if (seen.has(key)) return;
    seen.add(key);
    metrics.push({ fieldId, rollup });
  };

  rows.forEach(row => {
    push(row.fieldId);
    if (row.kind === 'diff') push(row.subtrahendId);
  });

  return metrics;
}

function toNumber(item: IDataItem | undefined): number {
  const raw = item?.value;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (typeof raw === 'string') {
    const num = Number(raw.replace(/,/g, ''));
    return Number.isFinite(num) ? num : 0;
  }
  return 0;
}

/**
 * 宿主返回「行 × 指标」二维数组。表格不分组，正常只有一行；
 * 万一宿主按维度返回了多行，这里按列求和，保证总量对得上。
 */
export function columnTotals(data: IData | undefined, seriesCount: number): number[] {
  const totals = new Array(seriesCount).fill(0) as number[];
  const rows = Array.isArray(data) ? data : [];

  rows.forEach(row => {
    if (!Array.isArray(row) || row.length === 0) return;
    // 个别版本会把分组标签塞进行首，按列数反推偏移量
    const offset = Math.max(0, row.length - seriesCount);
    const cells = row.slice(offset);
    cells.forEach((cell, index) => {
      if (index < seriesCount) totals[index] += toNumber(cell);
    });
  });

  return totals;
}

export interface TableRowResult {
  id: string;
  label: string;
  value: number;
  ratio: number | null;
  isBase: boolean;
}

export interface TableResult {
  rows: TableRowResult[];
  baseLabel: string;
  baseValue: number;
  total: number;
}

export function computeTable(
  config: PluginConfig,
  data: IData | undefined,
  nameOf: (fieldId: string) => string,
): TableResult {
  const metrics = collectMetrics(config.rows, config.rollup);
  const totals = columnTotals(data, metrics.length);
  const columnOf = new Map<string, number>();
  metrics.forEach((metric, index) => columnOf.set(`${metric.fieldId}|${metric.rollup}`, index));

  const valueOf = (fieldId: string | undefined): number => {
    if (!fieldId) return 0;
    const index = columnOf.get(`${fieldId}|${config.rollup}`);
    return index === undefined ? 0 : totals[index] ?? 0;
  };

  const rawRows = config.rows.map(row => ({
    id: row.id,
    label:
      row.label ||
      (row.kind === 'diff'
        ? `${nameOf(row.fieldId)} − ${nameOf(row.subtrahendId)}`
        : nameOf(row.fieldId)),
    value: row.kind === 'diff' ? valueOf(row.fieldId) - valueOf(row.subtrahendId) : valueOf(row.fieldId),
  }));

  const base = rawRows.find(row => row.id === config.baseRowId) ?? rawRows[0];
  const baseValue = base?.value ?? 0;

  const rows: TableRowResult[] = rawRows.map(row => ({
    ...row,
    ratio: baseValue !== 0 ? row.value / baseValue : null,
    isBase: row.id === base?.id,
  }));

  const sorted = config.sortByRatio
    ? [...rows].sort((a, b) => {
        if (a.ratio === null) return 1;
        if (b.ratio === null) return -1;
        return b.ratio - a.ratio;
      })
    : rows;

  // 合计只累加勾了「计入合计」的行，避免金额与毛利额被重复相加
  const included = new Set(config.rows.filter(row => row.includeInTotal !== false).map(row => row.id));
  const total = rows.reduce((sum, row) => (included.has(row.id) ? sum + row.value : sum), 0);

  return { rows: sorted, baseLabel: base?.label ?? '—', baseValue, total };
}

/**
 * 横向布局：宿主按行维度分组后，每行是一组，列是指标。
 * 个别版本会把分组标签塞进行首，按列数反推偏移量。
 */
export interface PivotGroupRow {
  /** 每个分组维度一个值，第 0 个是行维度，后面是展示列 */
  head: string[];
  label: string;
  values: number[];
}

export function normalizeGroups(data: IData | undefined, seriesCount: number): PivotGroupRow[] {
  const rows = Array.isArray(data) ? data : [];

  return rows
    .filter(row => Array.isArray(row) && row.length > 0)
    .map((row, index) => {
      const offset = Math.max(0, row.length - seriesCount);
      const cells = offset > 0 ? row.slice(offset) : row;

      // 分组值可能作为独立单元格返回（每个维度一个），也可能只有 groupKey
      let head = row
        .slice(0, offset)
        .map(cell => String(cell?.text ?? cell?.value ?? '').trim());

      if (!head.length) {
        const fromKey = row.find(cell => cell?.groupKey)?.groupKey;
        if (fromKey) head = [String(fromKey)];
      }

      const label = head[0] || row[0]?.text || `第 ${index + 1} 行`;
      return { head, label: String(label), values: cells.map(cell => toNumber(cell)) };
    });
}

export interface PivotMetric {
  id: string;
  label: string;
}

export interface PivotRow {
  label: string;
  /** 展示列的值，长度与 displayFieldIds 一致 */
  dims: string[];
  values: number[];
  ratios: (number | null)[];
}

export interface PivotResult {
  metrics: PivotMetric[];
  rows: PivotRow[];
  totals: number[];
  totalRatios: (number | null)[];
  baseLabel: string;
}

export function computePivot(
  config: PluginConfig,
  data: IData | undefined,
  nameOf: (fieldId: string) => string,
): PivotResult {
  const refs = collectMetrics(config.rows, config.rollup);
  const columnOf = new Map<string, number>();
  refs.forEach((metric, index) => columnOf.set(`${metric.fieldId}|${metric.rollup}`, index));

  const groups = normalizeGroups(data, refs.length);
  const displayCount = config.displayFieldIds.length;

  const metrics: PivotMetric[] = config.rows.map(row => ({
    id: row.id,
    label:
      row.label ||
      (row.kind === 'diff'
        ? `${nameOf(row.fieldId)} − ${nameOf(row.subtrahendId)}`
        : nameOf(row.fieldId)),
  }));

  const valueOf = (values: number[], fieldId: string | undefined): number => {
    if (!fieldId) return 0;
    const index = columnOf.get(`${fieldId}|${config.rollup}`);
    return index === undefined ? 0 : values[index] ?? 0;
  };

  const baseIndex = Math.max(
    0,
    config.rows.findIndex(row => row.id === config.baseRowId),
  );

  const rows: PivotRow[] = groups.map(group => {
    const values = config.rows.map(row =>
      row.kind === 'diff'
        ? valueOf(group.values, row.fieldId) - valueOf(group.values, row.subtrahendId)
        : valueOf(group.values, row.fieldId),
    );
    const baseValue = values[baseIndex] ?? 0;
    return {
      label: group.label,
      dims: Array.from({ length: displayCount }, (_, index) => group.head[index + 1] ?? ''),
      values,
      ratios: values.map(value => (baseValue !== 0 ? value / baseValue : null)),
    };
  });

  const sorted = config.sortByRatio
    ? [...rows].sort((a, b) => (b.values[baseIndex] ?? 0) - (a.values[baseIndex] ?? 0))
    : rows;

  const totals = metrics.map((_, index) =>
    rows.reduce((sum, row) => sum + (row.values[index] ?? 0), 0),
  );
  const totalBase = totals[baseIndex] ?? 0;

  return {
    metrics,
    rows: sorted,
    totals,
    totalRatios: totals.map(value => (totalBase !== 0 ? value / totalBase : null)),
    baseLabel: metrics[baseIndex]?.label ?? '—',
  };
}

export function formatValue(value: number, decimals: number, unit: PluginConfig['unit']): string {
  if (!Number.isFinite(value)) return '—';
  const scaled = unit === 'wan' ? value / 10000 : value;
  const fixed = scaled.toFixed(decimals);
  const [intPart, decimalPart] = fixed.split('.');
  const withComma = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const body = decimalPart ? `${withComma}.${decimalPart}` : withComma;
  return unit === 'wan' ? `${body} 万` : body;
}

export function formatPercent(ratio: number | null, decimals: number): string {
  if (ratio === null || !Number.isFinite(ratio)) return '—';
  return `${(ratio * 100).toFixed(decimals)}%`;
}

/** 条形宽度：超过 100% 时按 100% 画，负数不画 */
export function barWidth(ratio: number | null): number {
  if (ratio === null || !Number.isFinite(ratio) || ratio <= 0) return 0;
  return Math.min(1, ratio) * 100;
}
