import React, { useState } from 'react';
import { CircleCheck, CircleDashed, SlidersHorizontal, Layers3 } from 'lucide-react';
import { n, report, baseline, percent } from './data.js';
const total = report.positives;
const xy = (i, hits) => [(100 * i) / n, 100 - (100 * hits) / total];
function coords(counts) {
  return counts.map((hits, i) => xy(i, hits).join(',')).join(' ');
}
export function Chart({ counts, k, model, setBudget }) {
  const [hover, setHover] = useState(null);
  const focus = hover ?? k,
    x = (100 * focus) / n,
    y = 100 - (100 * counts[focus]) / total;
  const diff = (100 * (counts[k] - baseline.counts[k])) / total;
  function index(event) {
    const r = event.currentTarget.getBoundingClientRect();
    return Math.min(n, Math.max(0, Math.round((n * (event.clientX - r.left)) / r.width)));
  }
  return (
    <section className="panel chart">
      <div className="spread">
        <h2>Regression coverage</h2>
        <div className="legend">
          <span>
            <b />
            {model}
          </span>
          <span>
            <b />
            Cost ratio
          </span>
        </div>
      </div>
      <div className="stat">
        <strong>{percent(counts[k] / total)}</strong>
        <span className={diff >= 0 ? 'gain' : 'loss'}>
          {diff > 0 ? '+' : ''}
          {diff.toFixed(1)} pp vs. cost ratio
        </span>
      </div>
      <div
        className="plot"
        onPointerMove={(e) => setHover(index(e))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => setBudget(Math.max(1, Math.round((100 * index(e)) / n)))}
      >
        {[0, 25, 50, 75, 100].map((p) => (
          <div key={p} className="hline" style={{ top: p + '%' }}>
            <span>{100 - p}%</span>
          </div>
        ))}
        {[0, 20, 40, 60, 80, 100].map((p) => (
          <span className="xlabel" key={p} style={{ left: p + '%' }}>
            {p}%
          </span>
        ))}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={
            'Regression recall by test budget. ' +
            counts[k] +
            ' caught versus ' +
            baseline.counts[k] +
            ' with cost ranking.'
          }
        >
          <defs>
            <linearGradient id="fade" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#7356f0" stopOpacity=".19" />
              <stop offset="1" stopColor="#7356f0" stopOpacity=".015" />
            </linearGradient>
          </defs>
          <polygon fill="url(#fade)" points={coords(counts) + ' 100,100 0,100'} />
          <line
            x1="0"
            x2="100"
            y1="100"
            y2="0"
            stroke="#bbc0cc"
            strokeDasharray="4 5"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            fill="none"
            stroke="#1ba28a"
            strokeLinejoin="round"
            strokeWidth="2.8"
            vectorEffect="non-scaling-stroke"
            points={coords(baseline.counts)}
          />
          <polyline
            fill="none"
            stroke="#6745e6"
            strokeLinejoin="round"
            strokeWidth="3.2"
            vectorEffect="non-scaling-stroke"
            points={coords(counts)}
          />
        </svg>
        <div className="guide" style={{ left: x + '%' }}>
          <i style={{ top: y + '%' }} />
        </div>
        {hover === null ? (
          <div className="random">Random selection</div>
        ) : (
          <div
            className="tooltip"
            style={
              x < 60 ? { left: x + '%', marginLeft: 12 } : { right: 100 - x + '%', marginRight: 12 }
            }
          >
            <b>{focus} tests</b>
            <div>
              {model} · {counts[focus]} found
            </div>
            <div>Cost ratio · {baseline.counts[focus]} found</div>
          </div>
        )}
      </div>
      <div className="axis">Share of queries tested</div>
    </section>
  );
}
export function Budget({ budget, setBudget, k, hits, go }) {
  return (
    <section className="panel budget">
      <div className="spread">
        <h2>Test budget</h2>
        <SlidersHorizontal size={18} color="#818596" />
      </div>
      <div className="stat">
        <strong>{budget}%</strong>
        <span className="quiet">
          {k} of {n} tests
        </span>
      </div>
      <input
        aria-label="Share of queries to test"
        type="range"
        min="1"
        max="100"
        value={budget}
        style={{ '--progress': ((budget - 1) / 99) * 100 + '%' }}
        onChange={(e) => setBudget(Number(e.target.value))}
      />
      <div className="presets">
        {[10, 25, 50, 75, 100].map((b) => (
          <button key={b} className={b === budget ? 'on' : ''} onClick={() => setBudget(b)}>
            {b}%
          </button>
        ))}
      </div>
      <div className="summary">
        <button onClick={() => go('caught')}>
          <CircleCheck size={17} color="#0b996c" />
          Regressions caught
          <strong>
            {hits} <em>/ {total}</em>
          </strong>
        </button>
        <button onClick={() => go('missed')}>
          <CircleDashed size={17} color="#da792c" />
          Missed regressions<strong>{total - hits}</strong>
        </button>
        <button onClick={() => go('untested')}>
          <Layers3 size={17} color="#7169a6" />
          Tests skipped<strong>{n - k}</strong>
        </button>
      </div>
    </section>
  );
}
