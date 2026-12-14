import { Fragment } from 'react';
import { formatPercent, formatValue, type PivotResult } from '../lib/table';
import type { PluginConfig } from '../lib/types';

interface Props {
  config: PluginConfig;
  result: PivotResult;
  groupLabel: string;
  displayLabels: string[];
}

export function PivotTable({ config, result, groupLabel, displayLabels }: Props) {
  const title = config.title || 'SKU 指标占比';
  const empty = result.rows.length === 0;

  const renderValue = (value: number) => (
    <span className={value < 0 && config.negativeRed ? 'rt-neg' : undefined}>
      {formatValue(value, config.decimals, config.unit)}
    </span>
  );

  return (
    <section className="rt">
      <header className="rt-head">
        <h2 className="rt-title" title={title}>
          {title}
        </h2>
        <span className="rt-base">
          占比基准 <b>{result.baseLabel}</b>
        </span>
      </header>

      {empty ? (
        <div className="rt-empty">还没有数据，请检查行维度与数据范围。</div>
      ) : (
        <div className="pt-scroll">
          <table className="pt">
            <thead>
              <tr>
                <th rowSpan={2} className="pt-corner">
                  {groupLabel}
                </th>
                {displayLabels.map((label, index) => (
                  <th key={`${label}-${index}`} rowSpan={2} className="pt-dim-head">
                    {label}
                  </th>
                ))}
                {result.metrics.map(metric => (
                  <th key={metric.id} colSpan={2} className="pt-metric">
                    {metric.label}
                  </th>
                ))}
              </tr>
              <tr>
                {result.metrics.map(metric => (
                  <Fragment key={metric.id}>
                    <th className="pt-sub">汇总</th>
                    <th className="pt-sub">占比</th>
                  </Fragment>
                ))}
              </tr>
            </thead>

            <tbody>
              {result.rows.map((row, rowIndex) => (
                <tr key={`${row.label}-${rowIndex}`}>
                  <td className="pt-label" title={row.label}>
                    {row.label}
                  </td>
                  {displayLabels.map((label, index) => (
                    <td key={`${label}-${index}`} className="pt-dim" title={row.dims[index]}>
                      {row.dims[index] || '—'}
                    </td>
                  ))}
                  {result.metrics.map((metric, index) => (
                    <Fragment key={metric.id}>
                      <td className="pt-val pt-group-start">{renderValue(row.values[index] ?? 0)}</td>
                      <td className="pt-pct">{formatPercent(row.ratios[index] ?? null, config.ratioDecimals)}</td>
                    </Fragment>
                  ))}
                </tr>
              ))}
            </tbody>

            {config.showTotal && (
              <tfoot>
                <tr>
                  <td className="pt-label" colSpan={1 + displayLabels.length}>
                    合计
                  </td>
                  {result.metrics.map((metric, index) => (
                    <Fragment key={metric.id}>
                      <td className="pt-val pt-group-start">{renderValue(result.totals[index] ?? 0)}</td>
                      <td className="pt-pct">
                        {formatPercent(result.totalRatios[index] ?? null, config.ratioDecimals)}
                      </td>
                    </Fragment>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </section>
  );
}
