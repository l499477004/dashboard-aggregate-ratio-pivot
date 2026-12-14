import type { ICategory, IData, IDataItem, IDataRange } from '@lark-base-open/js-sdk';

/** 插件运行状态，与 SDK 的 DashboardState 对齐 */
export type PluginState = 'Create' | 'Config' | 'View' | 'FullScreen';

export type RollupKey = 'SUM' | 'AVERAGE' | 'MAX' | 'MIN';

/** field = 单个数值字段；diff = 两个字段相减（如 实际金额 − 成本 = 毛利额） */
export type RowKind = 'field' | 'diff';

/** horizontal = 行是 SKU 等维度，指标横向排；vertical = 行是指标 */
export type Layout = 'horizontal' | 'vertical';

export interface RowConfig {
  id: string;
  kind: RowKind;
  /** 空字符串时按字段名自动生成 */
  label: string;
  /** field 类型用这个；diff 类型作被减数 */
  fieldId: string;
  /** 仅 diff 类型：减数 */
  subtrahendId: string;
  /** 是否计入合计行；同时有金额和毛利额时只勾支出项，避免重复计算 */
  includeInTotal: boolean;
}

export interface PluginConfig {
  version: 2;
  title: string;
  tableId: string;
  /** 空字符串表示全部数据 */
  viewId: string;
  layout: Layout;
  /** 横向布局的行维度，通常是 SKU；纵向布局不用 */
  groupFieldId: string;
  /** 展示列：只跟着 SKU 一起显示，不参与计算，如类目、店铺 */
  displayFieldIds: string[];
  rollup: RollupKey;
  rows: RowConfig[];
  /** 作为 100% 基准的行；空则取第一行 */
  baseRowId: string;
  /** 汇总值小数位 */
  decimals: number;
  /** 占比小数位 */
  ratioDecimals: number;
  /** 金额单位：none = 原值，wan = 万元 */
  unit: 'none' | 'wan';
  showBar: boolean;
  showTotal: boolean;
  sortByRatio: boolean;
  negativeRed: boolean;
  accent: string;
}

export interface TableMeta {
  id: string;
  name: string;
}

export interface HostTheme {
  dark: boolean;
  bgColor: string;
  textColor: string;
  subTextColor: string;
  palette: string[];
}

/** 宿主能力抽象：真实 SDK 与本地 Mock 都实现这一层 */
export interface HostApi {
  readonly isMock: boolean;
  readonly state: PluginState;
  getTableList(): Promise<TableMeta[]>;
  getCategories(tableId: string): Promise<ICategory[]>;
  getTableDataRange(tableId: string): Promise<IDataRange[]>;
  getConfig(): Promise<PluginConfig | null>;
  saveConfig(config: PluginConfig): Promise<boolean>;
  getPreviewData(config: PluginConfig): Promise<IData>;
  getData(): Promise<IData>;
  setRendered(): Promise<boolean>;
  getTheme(): Promise<HostTheme>;
  onDataChange(cb: (data: IData) => void): () => void;
  onConfigChange(cb: (config: PluginConfig | null) => void): () => void;
  onThemeChange(cb: (theme: HostTheme) => void): () => void;
}

export type { ICategory, IData, IDataItem, IDataRange };
