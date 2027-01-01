import { hosted as isCloud } from './session.js';
import { Advisor } from './Advisor.jsx';
import { call } from './session.js';
import React, { useRef, useState, useEffect } from 'react';
import { X, Play, FileJson, Eraser, GitCompareArrows, TriangleAlert, Code2 } from 'lucide-react';
import { analyze, root } from './inference.js';
import { rows, rf, percent, formatMS, ratio } from './data.js';
const api = document.documentElement.dataset.mode === 'api';
const pretty = (p) => JSON.stringify([{ Plan: p }], null, 2);
const pair = (r) => [pretty(r.before.plan), pretty(r.after.plan)];
const sample = rows.find((r) => r.regressed && r.scores[rf] > 0.9);
function Tree({ plan }) {
  const nodes = [];
  function walk(node, level) {
    nodes.push(
      <div key={nodes.length} className="node" style={{ marginLeft: Math.min(level * 12, 90) }}>
        <strong>{node['Node Type']}</strong>
        <span>{node['Relation Name'] || node['Index Name'] || ''}</span>
        <small>
          {node['Plan Rows'].toLocaleString('en-US')} rows · cost {node['Total Cost']}
        </small>
      </div>,
    );
    (node.Plans || []).forEach((kid) => walk(kid, level + 1));
  }
  walk(root(plan), 0);
  return <div className="tree">{nodes}</div>;
}
function Compare({ plans, result }) {
  return (
    <>
      <Advisor plans={plans} />
      <div className="signalTitle">
        <GitCompareArrows size={18} />
        <h2>Plan changes</h2>
      </div>
      <ul className="signals">
        {result.changes.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <div className="two">
        {plans.map((p, i) => (
          <div key={i}>
            <h3>{i ? 'After' : 'Before'}</h3>
            <Tree plan={p} />
          </div>
        ))}
      </div>
    </>
  );
}
export function Drawer({ row, model, close, openLab }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = old;
      dialog.close();
    };
  }, []);
  const plans = [row.before.plan, row.after.plan];
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-label="Query details"
    >
      <div className="drawer">
        <div className="spread">
          <div className="eyebrow">{row.id} · HELPDESK</div>
          <button className="icon" aria-label="Close details" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <h1>{row.title}</h1>
        <p>
          {row.change} · {row.regressed ? 'Measured regression' : 'Below regression threshold'}
        </p>
        <pre>{row.sql}</pre>
        <div className="facts">
          <div>
            <small>{model} risk</small>
            <b>{percent(row.scores[model])}</b>
          </div>
          <div>
            <small>Before</small>
            <b>{formatMS(row.before.ms)} ms</b>
          </div>
          <div>
            <small>After</small>
            <b>{formatMS(row.after.ms)} ms</b>
          </div>
          <div>
            <small>Time ratio</small>
            <b>{ratio(row)}</b>
          </div>
        </div>
        <details>
          <summary>View five measured runs (ms)</summary>
          <p>Before · {row.before.trials.join(' / ')}</p>
          <p>After · {row.after.trials.join(' / ')}</p>
        </details>
        <Compare plans={plans} result={analyze(...plans)} />
        <p className="note">
          Node costs are PostgreSQL estimates. The timing ratio uses the median measured execution
          times.
        </p>
        <button className="primary" onClick={() => openLab(row)}>
          <Code2 size={17} />
          Open in plan lab
        </button>
      </div>
    </dialog>
  );
}
export function Lab({ seed }) {
  const [values, setValues] = useState(pair(seed || sample));
  const [result, setResult] = useState(null),
    [error, setError] = useState(''),
    [pending, setPending] = useState(false);
  function update(next) {
    setValues(next);
    setResult(null);
    setError('');
  }
  async function run() {
    setPending(true);
    setError('');
    setResult(null);
    try {
      const plans = values.map((s, i) => {
        if (s.length > 1500000) throw Error('Use a plan smaller than 1.5 million characters.');
        try {
          return JSON.parse(s);
        } catch {
          throw Error((i ? 'After' : 'Before') + ' must be valid EXPLAIN JSON.');
        }
      });
      let answer = analyze(...plans);
      if (api) {
        answer = await call('/api/predict', { before: plans[0], after: plans[1] });
      }
      setResult({ plans, ...answer });
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <div className="heading">
        <div>
          <h1>Plan lab</h1>
          <p>Paste two PostgreSQL plans for the same query to estimate slowdown risk.</p>
        </div>
        <div className="actions">
          <button className="secondary" disabled={pending} onClick={() => update(pair(sample))}>
            <FileJson size={16} />
            Load example
          </button>
          <button className="secondary" disabled={pending} onClick={() => update(['', ''])}>
            <Eraser size={16} />
            Clear
          </button>
        </div>
      </div>
      <section className="panel lab">
        <p className="hint">
          Capture each plan with <code>EXPLAIN (FORMAT JSON) SELECT …</code> before and after an
          index change.
        </p>
        <div className="two">
          {values.map((v, i) => (
            <label key={i}>
              {i ? 'After change' : 'Before change'}
              <textarea
                spellCheck="false"
                disabled={pending}
                placeholder="Paste one JSON plan"
                value={v}
                onChange={(e) => update(values.map((s, j) => (i === j ? e.target.value : s)))}
              />
            </label>
          ))}
        </div>
        <div className="spread">
          <small>
            {api ? (isCloud ? 'Hosted FastAPI inference' : 'Local FastAPI inference') : 'Processed in your browser'} · Random forest · No SQL
            execution
          </small>
          <button className="primary" disabled={pending} onClick={run}>
            <Play size={16} />
            {pending ? 'Analyzing…' : 'Analyze plans'}
          </button>
        </div>
        {error && (
          <p className="error" role="alert">
            <TriangleAlert size={17} />
            {error}
          </p>
        )}
      </section>
      {result && (
        <section className="panel lab results" aria-live="polite">
          <div className="stat">
            <strong>{percent(result.risk)}</strong>
            <h2>Regression risk score</h2>
          </div>
          <p>
            Use this score to prioritize testing. It is neither a calibrated probability nor a
            runtime estimate.
          </p>
          <Compare plans={result.plans} result={result} />
        </section>
      )}
    </>
  );
}
