import { FieldType, type IData, type IDataItem } from '@lark-base-open/js-sdk';
import type {
  CellValue,
  FilterState,
  LocalField,
  LocalRecord,
  LocalTable,
  PluginConfig,
  RollupKey,
} from './types';
import { collectMetrics } from './table';

/* ------------------------------------------------------------------ *
 * 本地取数与聚合
 *
 * 为什么不用宿主的 getData：飞书仪表盘的切片器不会作用到自定义插件上
 * （实测 onDataChange 不触发、getData 返回全量、dataRange 里没有 filterInfo），
 * 所以插件自己读记录、自己筛、自己按行维度汇总，输出与宿主同构的 IData，
 * 下游 computePivot / computeTable 完全不用改。
 * ------------------------------------------------------------------ */

const DATE_TYPES: FieldType[] = [FieldType.DateTime, FieldType.CreatedTime, FieldType.ModifiedTime];

export function isDateField(field: LocalField | undefined): boolean {
  return Boolean(field && DATE_TYPES.includes(field.fieldType));
}

/** 毫秒时间戳 → YYYY-MM-DD（按浏览器本地时区） */
export function formatDate(ms: number): string {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 把单元格值变成可显示、可比较的文本 */
export function textOf(value: CellValue, field?: LocalField): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    if (isDateField(field)) return formatDate(value);
    return String(value);
  }
  return String(value);
}

function numberOf(value: CellValue): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (typeof value === 'string') {
    const num = Number(value.replace(/,/g, ''));
    return Number.isFinite(num) ? num : NaN;
  }
  return NaN;
}

/** 多选字段在本地被拼成 "A,B"，筛选时要按单项匹配 */
function matchesField(record: LocalRecord, field: LocalField | undefined, values: string[]): boolean {
  if (!values.length) return true;
  const text = textOf(record.values[field?.fieldId ?? ''] ?? null, field);
  if (!text) return false;
  if (field?.fieldType === FieldType.MultiSelect) {
    return text.split(',').some(part => values.includes(part.trim()));
  }
  return values.includes(text);
}

function recordDay(record: LocalRecord, field: LocalField | undefined): string {
  if (!field) return '';
  const raw = record.values[field.fieldId];
  if (typeof raw === 'number') return formatDate(raw);
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? formatDate(parsed) : raw.slice(0, 10);
  }
  return '';
}

/** 按配置筛选记录：字段之间是「与」，同字段多值是「或」 */
export function filterRecords(table: LocalTable, state: FilterState): LocalRecord[] {
  const fieldMap = new Map(table.fields.map(field => [field.fieldId, field]));
  const active = state.filters.filter(filter => filter.values.length > 0);
  const dateFilter = state.dateFilter;
  const dateActive = Boolean(dateFilter && (dateFilter.start || dateFilter.end));

  if (!active.length && !dateActive) return table.records;

  const dateField = dateFilter ? fieldMap.get(dateFilter.fieldId) : undefined;

  return table.records.filter(record => {
    for (const filter of active) {
      const field = fieldMap.get(filter.fieldId);
      // 字段被删掉或换了表，残留的筛选条件直接忽略，否则会把整张表筛空
      if (!field) continue;
      if (!matchesField(record, field, filter.values)) return false;
    }
    if (dateFilter && dateActive) {
      const day = recordDay(record, dateField);
      if (!day) return false;
      if (dateFilter.start && day < dateFilter.start) return false;
      if (dateFilter.end && day > dateFilter.end) return false;
    }
    return true;
  });
}

interface Accumulator {
  count: number;
  sum: number;
  max: number;
  min: number;
}

function emptyAcc(): Accumulator {
  return { count: 0, sum: 0, max: Number.NEGATIVE_INFINITY, min: Number.POSITIVE_INFINITY };
}

function finalize(acc: Accumulator, rollup: RollupKey): number {
  if (!acc.count) return 0;
  switch (rollup) {
    case 'AVERAGE':
      return acc.sum / acc.count;
    case 'MAX':
      return acc.max;
    case 'MIN':
      return acc.min;
    default:
      return acc.sum;
  }
}

/**
 * 把记录聚合成宿主同构的 IData：
 * 横向布局每行 = [各分组维度的值..., 各指标汇总值...]；
 * 纵向布局不分组，只有一行指标。
 */
export function aggregateLocal(config: PluginConfig, table: LocalTable, state: FilterState): IData {
  const metrics = collectMetrics(config.rows, config.rollup);
  if (!metrics.length) return [];

  const fieldMap = new Map(table.fields.map(field => [field.fieldId, field]));
  const records = filterRecords(table, state);

  const useGroup = config.layout === 'horizontal' && Boolean(config.groupFieldId);
  const groupFieldIds = useGroup
    ? [config.groupFieldId, ...config.displayFieldIds].filter(
        (fieldId, index, list) => Boolean(fieldId) && list.indexOf(fieldId) === index,
      )
    : [];

  const buckets = new Map<string, { head: string[]; acc: Accumulator[] }>();

  records.forEach(record => {
    const head = groupFieldIds.map(fieldId => textOf(record.values[fieldId] ?? null, fieldMap.get(fieldId)));
    const key = head.join('\u0001');

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { head, acc: metrics.map(emptyAcc) };
      buckets.set(key, bucket);
    }

    metrics.forEach((metric, index) => {
      const value = numberOf(record.values[metric.fieldId] ?? null);
      if (!Number.isFinite(value)) return;
      const acc = bucket!.acc[index];
      acc.count += 1;
      acc.sum += value;
      if (value > acc.max) acc.max = value;
      if (value < acc.min) acc.min = value;
    });
  });

  // 不分组时即便没有记录也要给一行，避免纵向布局整块空白
  if (!useGroup && !buckets.size) {
    buckets.set('', { head: [], acc: metrics.map(emptyAcc) });
  }

  const ordered = [...buckets.values()].sort((a, b) =>
    a.head.join('\u0001').localeCompare(b.head.join('\u0001'), 'zh-Hans-CN'),
  );

  return ordered.map(bucket => {
    const cells: IDataItem[] = bucket.head.map(text => ({ value: text, text, groupKey: text }));
    metrics.forEach((metric, index) => {
      const value = finalize(bucket.acc[index], metric.rollup);
      cells.push({ value, text: String(value) });
    });
    return cells;
  });
}

/** 某字段出现过的所有值，用来生成筛选选项 */
export function distinctValues(table: LocalTable, fieldId: string, limit = 300): string[] {
  const field = table.fields.find(item => item.fieldId === fieldId);
  const seen = new Set<string>();

  for (const record of table.records) {
    const text = textOf(record.values[fieldId] ?? null, field);
    if (!text) continue;
    if (field?.fieldType === FieldType.MultiSelect) {
      text.split(',').forEach(part => {
        const item = part.trim();
        if (item) seen.add(item);
      });
    } else {
      seen.add(text);
    }
    if (seen.size >= limit) break;
  }

  return [...seen].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
}

/** 可以作为筛选维度的字段类型：非数值、非日期（日期单独走范围筛选） */
export function isFilterableType(type: FieldType): boolean {
  return [
    FieldType.Text,
    FieldType.SingleSelect,
    FieldType.MultiSelect,
    FieldType.Lookup,
    FieldType.Formula,
  ].includes(type);
}

export function isFilterableField(field: LocalField): boolean {
  return !isDateField(field) && isFilterableType(field.fieldType);
}

export const EMPTY_FILTER: FilterState = { filters: [], dateFilter: null };

/** 筛选字段的展示优先级：店铺、类目这类业务维度排前面 */
const FILTER_PRIORITY = [
  /店铺|门店|渠道/,
  /一级类目/,
  /品牌/,
  /二级类目/,
  /三级类目|品类|分类/,
  /状态/,
];

/** 组件筛选栏要放哪几个字段：排除行维度，按业务优先级取前 N 个 */
export function pickFilterFields(table: LocalTable, excludeFieldId: string, limit = 4): LocalField[] {
  return [...table.fields]
    .filter(field => field.fieldId !== excludeFieldId && isFilterableField(field))
    .map(field => ({
      field,
      priority: FILTER_PRIORITY.findIndex(pattern => pattern.test(field.fieldName)),
    }))
    .sort((a, b) => (a.priority < 0 ? 99 : a.priority) - (b.priority < 0 ? 99 : b.priority))
    .slice(0, limit)
    .map(item => item.field);
}

/** 取第一个日期字段作为日期范围筛选的依据 */
export function pickDateField(table: LocalTable): LocalField | undefined {
  return table.fields.find(isDateField);
}
