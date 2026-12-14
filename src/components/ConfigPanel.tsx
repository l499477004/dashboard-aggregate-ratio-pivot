import type { ICategory, IDataRange } from '@lark-base-open/js-sdk';
import { ACCENT_PRESETS, ROLLUP_LABEL, createRow, isGroupableField, isNumericField } from '../lib/config';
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
}: Props) {
  if (!config) {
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
              checked={config.sortByRatio}
              onChange={event => onPatch({ sortByRatio: event.target.checked })}
            />
            <span>{config.layout === 'horizontal' ? '按基准值降序' : '按占比降序'}</span>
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
