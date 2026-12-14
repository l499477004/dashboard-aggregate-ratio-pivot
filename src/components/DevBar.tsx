import { useEffect, useState } from 'react';
import { mockControls } from '../lib/mock';

const STATES: { key: 'Config' | 'View' | 'FullScreen'; label: string }[] = [
  { key: 'Config', label: '配置态' },
  { key: 'View', label: '展示态' },
  { key: 'FullScreen', label: '全屏' },
];

/** 仅本地预览时出现，用来模拟宿主状态和切片器 */
export function DevBar() {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(mockControls.state);
  const [slicer, setSlicer] = useState(mockControls.slicer);

  useEffect(
    () =>
      mockControls.subscribe(() => {
        setState(mockControls.state);
        setSlicer(mockControls.slicer);
      }),
    [],
  );

  const activeCount = Object.values(slicer).reduce((sum, list) => sum + list.length, 0);

  return (
    <div className="devbar">
      {open && (
        <div className="devbar-panel">
          <div className="devbar-group">
            <em>宿主状态</em>
            {STATES.map(item => (
              <button
                key={item.key}
                type="button"
                className={state === item.key ? 'on' : ''}
                onClick={() => mockControls.setState(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>

          {mockControls.slicers.map(def => (
            <div className="devbar-group" key={def.fieldId}>
              <em>切片 · {def.label}</em>
              {def.options.map(option => (
                <button
                  key={option}
                  type="button"
                  className={(slicer[def.fieldId] ?? []).includes(option) ? 'on' : ''}
                  onClick={() => mockControls.toggleSlicer(def.fieldId, option)}
                >
                  {option}
                </button>
              ))}
            </div>
          ))}

          <div className="devbar-group">
            <button type="button" onClick={() => mockControls.resetSlicer()}>
              清空切片
            </button>
          </div>
        </div>
      )}

      <button type="button" className="devbar-toggle" onClick={() => setOpen(!open)}>
        <span className="devbar-dot" />
        本地预览
        {activeCount > 0 && <b className="devbar-badge">{activeCount}</b>}
        <span className="devbar-arrow">{open ? '▾' : '▴'}</span>
      </button>
    </div>
  );
}
