import { barWidth, formatPercent, formatValue, type TableResult } from '../lib/table';
import type { PluginConfig } from '../lib/types';

interface Props {
  config: PluginConfig;
  result: TableResult;
}

export function MetricTable({ config, result }: Props) {
  const title = config.title || '指标占比';
  const empty = result.rows.length === 0;

  const renderValue = (value: number) => {
    const isNegative = value < 0;
    return (
      <span className={isNegative && config.negativeRed ? 'rt-neg' : undefined}>
        {formatValue(value, config.decimals, config.unit)}
      </span>
    );
  };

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
        <div className="rt-empty">还没有添加指标行，请在右侧配置。</div>
      ) : (
        <div className="rt-scroll">
          <table className="rt-table">
            <thead>
              <tr>
                <th className="rt-col-name">指标</th>
                <th className="rt-col-value">汇总</th>
                <th className="rt-col-ratio">占比</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map(row => (
                <tr key={row.id} className={row.isBase ? 'is-base' : undefined}>
                  <td className="rt-col-name">
                    <span className="rt-name" title={row.label}>
                      {row.label}
                    </span>
                  </td>
                  <td className="rt-col-value">{renderValue(row.value)}</td>
                  <td className="rt-col-ratio">
                    {config.showBar && (
                      <span className="rt-bar">
                        <i
                          style={{ width: `${barWidth(row.ratio)}%` }}
                          className={row.value < 0 ? 'is-neg' : undefined}
                        />
                      </span>
                    )}
                    <span className="rt-pct">{formatPercent(row.ratio, config.ratioDecimals)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
            {config.showTotal && (
              <tfoot>
                <tr>
                  <td className="rt-col-name">
                    <span className="rt-name">合计</span>
                  </td>
                  <td className="rt-col-value">{renderValue(result.total)}</td>
                  <td className="rt-col-ratio">
                    <span className="rt-pct">
                      {formatPercent(
                        result.baseValue !== 0 ? result.total / result.baseValue : null,
                        config.ratioDecimals,
                      )}
                    </span>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </section>
  );
}
