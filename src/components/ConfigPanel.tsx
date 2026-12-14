import { useRef, useState } from 'react';
import type { ICategory, IDataRange } from '@lark-base-open/js-sdk';
import { ACCENT_PRESETS, ROLLUP_LABEL, createRow, isGroupableField, isNumericField } from '../lib/config';
import { isFilterableType } from '../lib/local';
import { RATIO_BAND_COLORS } from '../lib/table';
import type { PluginConfig, RollupKey, RowConfig, TableMeta } from '../lib/types';

interface Props {
  config: PluginConfig | null;
  tables: TableMeta[];
  categories: ICategory[];
  ranges: IDataRange[];
  saving: boolean;
  saved: boolean;
  onPatch: (patch: Partial<PluginConfig>) => void;
  onTableChange: (tableId: string) => void;
  onSave: () => void;
}

/**
 * 区间边界输入。要保留用户正在敲的文本（比如刚敲的逗号），
 * 否则 "0,5," 会被 parse 成 [0,5] 再把输入框覆盖回去，逗号永远敲不进去。
 * 只有值被外部改掉（换表、重置）时才同步文本。
 */
function BoundsInput({
  value,
  placeholder,
  onChange,
}: {
  value: number[];
  placeholder: string;
  onChange: (bounds: number[]) => void;
}) {
  const [text, setText] = useState(() => value.join(', '));
  const emitted = useRef(value.join(', '));

  const joined = value.join(', ');
  if (joined !== emitted.current) {
    emitted.current = joined;
    setText(joined);
  }

  const commit = (next: string) => {
    setText(next);
    const bounds = next
      .split(/[,，\s]+/)
      .map(part => Number(part))
      .filter(num => Number.isFinite(num))
      .sort((a, b) => a - b);
    if (!bounds.length) return;
    emitted.current = bounds.join(', ');
    onChange(bounds);
  };

  return (
    <input
      className="control"
      value={text}
      placeholder={placeholder}
      onChange={event => commit(event.target.value)}
    />
  );
}

/** 区间边界要保留用户正在输入的文本（比如刚敲的逗号），所以单独管一份本地状态 */
function DistributionSection({
  config,
  options,
  onPatch,
}: {
  config: PluginConfig;
  options: { id: string; label: string }[];
  onPatch: (patch: Partial<PluginConfig>) => void;
}) {
  const patch = (next: Partial<PluginConfig['distribution']>) =>
    onPatch({ distribution: { ...config.distribution, ...next } });

  return (
    <section className="field-group">
      <label className="field-label">分布统计</label>

      <label className="switch">
        <input
          type="checkbox"
          checked={config.distribution.enabled}
          onChange={event => patch({ enabled: event.target.checked })}
        />
        <span>表格下方显示占比分布</span>
      </label>

      {config.distribution.enabled && (
        <>
          <select
            className="control"
            value={config.distribution.rowId}
            onChange={event => patch({ rowId: event.target.value })}
          >
            {options.map(option => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>

          <BoundsInput
            value={config.distribution.bounds}
            placeholder="0, 5, 10, 20"
            onChange={bounds => patch({ bounds })}
          />

          <p className="field-tip">
            按所选指标的占比分区间，统计每段有多少行。边界单位 %，逗号分隔：0, 5, 10, 20 会切成
            &lt;0、0~5、5~10、10~20、≥20 五段。
          </p>
        </>
      )}
    </section>
  );
}

/** 占比列进度条：条长按占比画，颜色按区间分 */
function RatioBarSection({
  config,
  onPatch,
}: {
  config: PluginConfig;
  onPatch: (patch: Partial<PluginConfig>) => void;
}) {
  const patch = (next: Partial<PluginConfig['ratioBar']>) =>
    onPatch({ ratioBar: { ...config.ratioBar, ...next } });

  const bounds = config.ratioBar.bounds;
  const bands = bounds.length + 1;

  return (
    <section className="field-group">
      <label className="field-label">
        占比进度条
        <span className="field-count">{config.ratioBar.enabled ? '开' : '关'}</span>
      </label>

      <label className="switch">
        <input
          type="checkbox"
          checked={config.ratioBar.enabled}
          onChange={event => patch({ enabled: event.target.checked })}
        />
        <span>在占比列显示进度条</span>
      </label>

      {config.ratioBar.enabled && (
        <>
          <label className="switch">
            <input
              type="checkbox"
              checked={config.ratioBar.colored}
              onChange={event => patch({ colored: event.target.checked })}
            />
            <span>按数值区间区分颜色</span>
          </label>

          {config.ratioBar.colored && (
            <>
              <BoundsInput value={bounds} placeholder="0, 10, 20, 30" onChange={next => patch({ bounds: next })} />

              <div className="band-legend">
                {Array.from({ length: bands }, (_, index) => (
                  <span className="band-item" key={index}>
                    <i style={{ background: RATIO_BAND_COLORS[Math.min(index, RATIO_BAND_COLORS.length - 1)] }} />
                    {bandLabel(index, bounds)}
                  </span>
                ))}
              </div>

              <p className="field-tip">
                分界点单位 %，逗号分隔，有 N 个分界点就分 N+1 段。负值固定落在第一段（红）。
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}

/** 第 index 段的区间文案，和 ratioBandIndex 的口径保持一致 */
function bandLabel(index: number, bounds: number[]): string {
  if (!bounds.length) return '全部';
  if (index === 0) return `< ${trim(bounds[0])}%`;
  if (index >= bounds.length) return `≥ ${trim(bounds[bounds.length - 1])}%`;
  return `${trim(bounds[index - 1])}% ~ ${trim(bounds[index])}%`;
}

function trim(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}


export function ConfigPanel({
  config,
  tables,
  categories,
  ranges,
  saving,
  saved,
  onPatch,
  onTableChange,
  onSave,
}: Props) {  if (!config) {
    return (
      <aside className="panel">
        <div className="panel-empty">数据源还没加载完成</div>
      </aside>
    );
  }

  const numberFields = categories.filter(isNumericField);
  const groupFields = categories.filter(isGroupableField);
  // 展示列只放文本/选项类字段，数值字段放进来没有意义
  const displayFields = groupFields.filter(field => !isNumericField(field));

  const nameOf = (fieldId: string) =>
    categories.find(field => field.fieldId === fieldId)?.fieldName ?? fieldId;

  const rowLabel = (row: RowConfig) =>
    row.label || (row.kind === 'diff' ? `${nameOf(row.fieldId)} − ${nameOf(row.subtrahendId)}` : nameOf(row.fieldId));

  const patchRow = (id: string, patch: Partial<RowConfig>) => {
    onPatch({ rows: config.rows.map(row => (row.id === id ? { ...row, ...patch } : row)) });
  };

  const removeRow = (id: string) => {
    const rows = config.rows.filter(row => row.id !== id);
    onPatch({
      rows,
      baseRowId: config.baseRowId === id ? (rows[0]?.id ?? '') : config.baseRowId,
    });
  };

  const addRow = () => {
    const used = new Set(config.rows.map(row => row.fieldId));
    const next = numberFields.find(field => !used.has(field.fieldId)) ?? numberFields[0];
    if (!next) return;
    onPatch({ rows: [...config.rows, createRow(next.fieldId)] });
  };

  const toggleDisplayField = (fieldId: string) => {
    const picked = config.displayFieldIds.includes(fieldId)
      ? config.displayFieldIds.filter(id => id !== fieldId)
      : [...config.displayFieldIds, fieldId].slice(0, 2);
    onPatch({ displayFieldIds: picked });
  };

  const addDiffRow = () => {
    if (numberFields.length < 2) return;
    const amountField =
      numberFields.find(field => /金额|销售额|收入|营收/.test(field.fieldName)) ?? numberFields[0];
    const costField =
      numberFields.find(field => /成本/.test(field.fieldName)) ?? numberFields[1];
    const row = createRow(amountField.fieldId, 'diff');
    row.subtrahendId = costField.fieldId;
    row.includeInTotal = false;
    onPatch({ rows: [...config.rows, row] });
  };

  /* ---------- 筛选维度 ---------- */

  const filterCandidates = categories.filter(
    field => field.fieldId !== config.groupFieldId && isFilterableType(field.fieldType),
  );

  const toggleFilterField = (fieldId: string) => {
    const current = config.filterFieldIds;
    const next = current.includes(fieldId)
      ? current.filter(id => id !== fieldId)
      : [...current, fieldId].slice(0, 6);
    onPatch({ filterFieldIds: next });
  };

  return (
    <aside className="panel">
      <header className="panel-head">
        <h3>插件配置</h3>
        <span className="panel-hint">改动会实时预览</span>
      </header>

      <div className="panel-body">
        <section className="field-group">
          <label className="field-label">数据表</label>
          <select
            className="control"
            value={config.tableId}
            onChange={event => onTableChange(event.target.value)}
          >
            {tables.map(table => (
              <option key={table.id} value={table.id}>
                {table.name}
              </option>
            ))}
          </select>
        </section>

        <section className="field-group">
          <label className="field-label">数据范围</label>
          <select
            className="control"
            value={config.viewId || 'ALL'}
            onChange={event => onPatch({ viewId: event.target.value === 'ALL' ? '' : event.target.value })}
          >
            {ranges.map(range => {
              const isView = 'viewId' in range;
              const key = isView ? range.viewId : `ALL-${range.type}`;
              return (
                <option key={key} value={isView ? range.viewId : 'ALL'}>
                  {isView ? range.viewName || range.viewId : '全部数据'}
                </option>
              );
            })}
          </select>
        </section>

        <section className="field-group">
          <label className="field-label">
            筛选维度
            <span className="field-count">{config.filterFieldIds.length || '自动'}</span>
          </label>
          <div className="chips">
            {filterCandidates.map(field => {
              const index = config.filterFieldIds.indexOf(field.fieldId);
              return (
                <button
                  key={field.fieldId}
                  type="button"
                  className={`chip ${index >= 0 ? 'chip-on' : ''}`}
                  onClick={() => toggleFilterField(field.fieldId)}
                >
                  {index >= 0 && <span className="chip-order">{index + 1}</span>}
                  {field.fieldName}
                </button>
              );
            })}
          </div>
          <p className="field-tip">
            勾选的字段会出现在组件顶部筛选栏，顺序即勾选顺序（最多 6 个）。不勾则自动取店铺、类目这类字段。
            日期筛选固定用表里第一个日期字段。
          </p>
        </section>

        <section className="field-group">
          <label className="field-label">布局</label>
          <div className="segmented">
            <button
              type="button"
              className={config.layout === 'horizontal' ? 'active' : ''}
              onClick={() => onPatch({ layout: 'horizontal' })}
            >
              行是维度
            </button>
            <button
              type="button"
              className={config.layout === 'vertical' ? 'active' : ''}
              onClick={() => onPatch({ layout: 'vertical' })}
            >
              行是指标
            </button>
          </div>
          <p className="field-tip">
            {config.layout === 'horizontal'
              ? '每个 SKU 一行，指标横向展开成「汇总 + 占比」两列。'
              : '每个指标一行，汇总和占比纵向排列，适合只看总量。'}
          </p>
        </section>

        {config.layout === 'horizontal' && (
          <section className="field-group">
            <label className="field-label">行维度</label>
            <select
              className="control"
              value={config.groupFieldId}
              onChange={event =>
                onPatch({
                  groupFieldId: event.target.value,
                  displayFieldIds: config.displayFieldIds.filter(id => id !== event.target.value),
                })
              }
            >
              <option value="">请选择（如 SKU）</option>
              {groupFields.map(field => (
                <option key={field.fieldId} value={field.fieldId}>
                  {field.fieldName}
                </option>
              ))}
            </select>
            <p className="field-tip">占比按每行自己的基准指标计算，不会跨行串味。</p>
          </section>
        )}

        {config.layout === 'horizontal' && (
          <section className="field-group">
            <label className="field-label">
              展示列
              <span className="field-count">{config.displayFieldIds.length || '无'}</span>
            </label>
            <div className="chips">
              {displayFields
                .filter(field => field.fieldId !== config.groupFieldId)
                .map(field => (
                  <button
                    key={field.fieldId}
                    type="button"
                    className={`chip ${config.displayFieldIds.includes(field.fieldId) ? 'chip-on' : ''}`}
                    onClick={() => toggleDisplayField(field.fieldId)}
                  >
                    {field.fieldName}
                  </button>
                ))}
            </div>
            <p className="field-tip">
              类目、店铺这类描述字段，只显示不参与计算。仪表盘分组维度上限 2 个，建议只加 1 个。
            </p>
          </section>
        )}

        {config.layout === 'horizontal' && (
          <section className="field-group">
            <label className="field-label">
              列宽
              <span className="field-count">
                {Object.keys(config.columnWidths).length ? `${Object.keys(config.columnWidths).length} 列已调` : '自动'}
              </span>
            </label>
            {Object.keys(config.columnWidths).length > 0 && (
              <button type="button" className="ghost-btn" onClick={() => onPatch({ columnWidths: {} })}>
                恢复自动列宽
              </button>
            )}
            <p className="field-tip">
              在表头的分隔线上左右拖动可以调列宽，双击把手恢复该列默认宽度。拖动结果会跟着配置一起保存。
            </p>
          </section>
        )}

        <section className="field-group">
          <label className="field-label">聚合方式</label>
          <select
            className="control"
            value={config.rollup}
            onChange={event => onPatch({ rollup: event.target.value as RollupKey })}
          >
            {Object.entries(ROLLUP_LABEL).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <p className="field-tip">SKU 日维度明细汇总请用「求和」，占比才是加权后的真实比值。</p>
        </section>

        <hr className="panel-divider" />

        <section className="field-group">
          <label className="field-label">
            {config.layout === 'horizontal' ? '指标列' : '指标行'}
            <span className="field-count">{config.rows.length}</span>
          </label>

          <div className="row-list">
            {config.rows.map(row => (
              <div className="row-card" key={row.id}>
                <div className="row-card-top">
                  <input
                    className="control"
                    value={row.label}
                    placeholder={rowLabel(row)}
                    onChange={event => patchRow(row.id, { label: event.target.value })}
                  />
                  <button
                    type="button"
                    className="row-del"
                    aria-label="删除"
                    onClick={() => removeRow(row.id)}
                    disabled={config.rows.length <= 1}
                  >
                    ×
                  </button>
                </div>

                <div className="row-card-mid">
                  <select
                    className="control control-sm"
                    value={row.kind}
                    onChange={event =>
                      patchRow(row.id, { kind: event.target.value as RowConfig['kind'] })
                    }
                  >
                    <option value="field">字段</option>
                    <option value="diff">相减</option>
                  </select>

                  <select
                    className="control"
                    value={row.fieldId}
                    onChange={event => patchRow(row.id, { fieldId: event.target.value })}
                  >
                    {numberFields.map(field => (
                      <option key={field.fieldId} value={field.fieldId}>
                        {field.fieldName}
                      </option>
                    ))}
                  </select>
                </div>

                {row.kind === 'diff' && (
                  <div className="row-card-mid">
                    <span className="row-op">−</span>
                    <select
                      className="control"
                      value={row.subtrahendId}
                      onChange={event => patchRow(row.id, { subtrahendId: event.target.value })}
                    >
                      <option value="">选择减数</option>
                      {numberFields.map(field => (
                        <option key={field.fieldId} value={field.fieldId}>
                          {field.fieldName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {config.layout === 'vertical' && (
                  <label className="row-flag">
                    <input
                      type="checkbox"
                      checked={row.includeInTotal !== false}
                      onChange={event => patchRow(row.id, { includeInTotal: event.target.checked })}
                    />
                    <span>计入合计</span>
                  </label>
                )}
              </div>
            ))}
          </div>

          <div className="row-actions">
            <button type="button" className="ghost-btn" onClick={addRow}>
              ＋ 添加指标
            </button>
            <button type="button" className="ghost-btn" onClick={addDiffRow}>
              ＋ 相减行
            </button>
          </div>
        </section>

        <section className="field-group">
          <label className="field-label">占比基准（100%）</label>
          <select
            className="control"
            value={config.baseRowId || config.rows[0]?.id || ''}
            onChange={event => onPatch({ baseRowId: event.target.value })}
          >
            {config.rows.map(row => (
              <option key={row.id} value={row.id}>
                {rowLabel(row)}
              </option>
            ))}
          </select>
          <p className="field-tip">选「实际金额」时，毛利额行的占比就是毛利率。</p>
        </section>

        <section className="field-group">
          <label className="field-label">
            排序
            <span className="field-count">
              {config.sortByRatio ? (config.sortOrder === 'asc' ? '升序' : '降序') : '关闭'}
            </span>
          </label>

          <label className="switch">
            <input
              type="checkbox"
              checked={config.sortByRatio}
              onChange={event => onPatch({ sortByRatio: event.target.checked })}
            />
            <span>按占比排序</span>
          </label>

          {config.sortByRatio && (
            <>
              <select
                className="control"
                value={config.sortRowId}
                onChange={event => onPatch({ sortRowId: event.target.value })}
              >
                <option value="">跟随占比基准</option>
                {config.rows.map(row => (
                  <option key={row.id} value={row.id}>
                    {rowLabel(row)}
                  </option>
                ))}
              </select>

              <div className="segmented">
                <button
                  type="button"
                  className={config.sortOrder === 'desc' ? 'active' : ''}
                  onClick={() => onPatch({ sortOrder: 'desc' })}
                >
                  降序 大→小
                </button>
                <button
                  type="button"
                  className={config.sortOrder === 'asc' ? 'active' : ''}
                  onClick={() => onPatch({ sortOrder: 'asc' })}
                >
                  升序 小→大
                </button>
              </div>
            </>
          )}

          <p className="field-tip">
            按所选指标的占比排序，默认降序。展示时点表头的「占比」可以临时切换升降序，只影响当前会话，不写回配置。
          </p>
        </section>

        <RatioBarSection config={config} onPatch={onPatch} />

        {config.layout === 'horizontal' && (
          <DistributionSection
            config={config}
            options={config.rows.map(row => ({ id: row.id, label: rowLabel(row) }))}
            onPatch={onPatch}
          />
        )}

        <hr className="panel-divider" />

        <section className="field-group">
          <label className="field-label">标题</label>
          <input
            className="control"
            value={config.title}
            placeholder="留空显示「指标占比」"
            onChange={event => onPatch({ title: event.target.value })}
          />
        </section>

        <section className="field-group">
          <label className="field-label">数值</label>
          <div className="row">
            <select
              className="control"
              value={config.unit}
              onChange={event => onPatch({ unit: event.target.value as PluginConfig['unit'] })}
            >
              <option value="none">原值</option>
              <option value="wan">万元</option>
            </select>
            <select
              className="control control-sm"
              value={String(config.decimals)}
              onChange={event => onPatch({ decimals: Number(event.target.value) })}
            >
              {[0, 1, 2].map(value => (
                <option key={value} value={value}>
                  {value} 位小数
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="field-group">
          <label className="field-label">占比小数位</label>
          <select
            className="control"
            value={String(config.ratioDecimals)}
            onChange={event => onPatch({ ratioDecimals: Number(event.target.value) })}
          >
            {[0, 1, 2].map(value => (
              <option key={value} value={value}>
                {value} 位
              </option>
            ))}
          </select>
        </section>

        <section className="field-group">
          {config.layout === 'vertical' && (
            <label className="switch">
              <input
                type="checkbox"
                checked={config.showBar}
                onChange={event => onPatch({ showBar: event.target.checked })}
              />
              <span>占比条形</span>
            </label>
          )}
          <label className="switch">
            <input
              type="checkbox"
              checked={config.showTotal}
              onChange={event => onPatch({ showTotal: event.target.checked })}
            />
            <span>合计行</span>
          </label>
          <label className="switch">
            <input
              type="checkbox"
              checked={config.negativeRed}
              onChange={event => onPatch({ negativeRed: event.target.checked })}
            />
            <span>负数标红</span>
          </label>
          <p className="field-tip">
            {config.layout === 'horizontal'
              ? '合计行是每列所有 SKU 的汇总，占比按汇总值重算。'
              : '合计行只累加勾了「计入合计」的行。同时有金额和毛利额时，只勾支出项，合计才是支出占销售额的比例。'}
          </p>
        </section>

        <section className="field-group">
          <label className="field-label">主题色</label>
          <div className="swatches">
            {ACCENT_PRESETS.map(color => (
              <button
                key={color}
                type="button"
                aria-label={color}
                className={`swatch ${config.accent.toLowerCase() === color.toLowerCase() ? 'swatch-on' : ''}`}
                style={{ background: color }}
                onClick={() => onPatch({ accent: color })}
              />
            ))}
          </div>
        </section>
      </div>

      <footer className="panel-foot">
        <button type="button" className="save-btn" onClick={onSave} disabled={saving}>
          {saving ? '保存中…' : saved ? '已保存' : '保存配置'}
        </button>
      </footer>
    </aside>
  );
}
