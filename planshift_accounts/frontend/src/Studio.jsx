import { hosted as isCloud } from './session.js';
import { Advisor } from './Advisor.jsx';
import { call } from './session.js';
import { Summary, AddTiming } from './Account.jsx';
import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Database,
  RefreshCw,
  ArrowRight,
  Download,
  Activity,
  GitCompareArrows,
  Search,
  ShieldCheck,
  LoaderCircle,
  CircleAlert,
  ArrowUpRight,
  FlaskConical,
} from 'lucide-react';

const request = (path, body) => call('/api/studio/' + path, body);
function download(row) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(row, null, 2)], { type: 'application/json' }),
  );
  a.download = 'planshift-run-' + row.id + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const ms = (x) =>
  Number(x.toFixed(3)).toLocaleString('en-US', { maximumFractionDigits: 3 }) + ' ms';
const tone = (s) =>
  s === 'Performance Regression'
    ? 'bad'
    : s === 'Improved'
      ? 'good'
      : s === 'Minor Slowdown'
        ? 'warn'
        : 'same';
const label = (s) => (s === 'Performance Regression' ? 'Regression' : s);
function Status({ value }) {
  return <span className={'ps-status ' + tone(value)}>{label(value)}</span>;
}
function Illustration() {
  return (
    <svg
      className="ps-art"
      viewBox="0 0 440 132"
      role="img"
      aria-label="A sequential table scan compared with a tree index lookup"
    >
      <defs>
        <pattern id="points" width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="#cfc5f8" />
        </pattern>
      </defs>
      <rect width="440" height="132" fill="url(#points)" opacity=".6" />
      <rect x="47" y="12" width="113" height="106" rx="10" fill="white" stroke="#c8bdf9" />
      {[0, 1, 2, 3, 4, 5].map((j) => (
        <g key={j} transform={'translate(57 ' + (22 + 15 * j) + ')'}>
          <rect width="93" height="11" fill={j === 4 ? '#6443db' : '#e5e0fa'} rx="3" />
          <path d="M15 0v11M58 0v11" stroke="white" strokeWidth="2" />
        </g>
      ))}
      <path d="M35 22v78m-5 -6l5 6 5-6" fill="none" stroke="#8670db" strokeWidth="2" />
      <circle cx="210" cy="65" r="18" fill="#fff" stroke="#dfd9f7" />
      <path
        d="M202 65h16m-6 -6 6 6-6 6"
        stroke="#7354df"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M333 23v17h-40v58m40 -58h40v58m-60 0v-11h-40v11m80 0v-11h40v11"
        fill="none"
        stroke="#beb3e9"
        strokeWidth="2"
      />
      <path d="M333 23v17h40v47h-20v11" fill="none" stroke="#6744e2" strokeWidth="2.5" />
      {[
        [333, 20],
        [293, 62],
        [373, 62],
        [273, 104],
        [313, 104],
        [353, 104],
        [393, 104],
      ].map(([x, y], i) => (
        <g key={x}>
          <rect
            x={x - 17}
            y={y - 10}
            width="34"
            height="20"
            rx="5"
            fill={[0, 2, 5].includes(i) ? '#6845dd' : '#f0ecff'}
            stroke={[0, 2, 5].includes(i) ? '#5638cb' : '#c9bdf8'}
          />
          <path
            d={'M' + (x - 7) + ' ' + y + 'h14'}
            stroke={[0, 2, 5].includes(i) ? 'white' : '#c9bdf8'}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      ))}
    </svg>
  );
}
function Result({ row, go }) {
  let left = row.before,
    right = row.after,
    m = left.PlanShift,
    a = left['Execution Time'],
    b = right['Execution Time'];
  const ratio =
    a === b
      ? 'Same time'
      : (Math.max(a, b) / Math.min(a, b)).toFixed(2) + '× ' + (a > b ? 'faster' : 'slower');
  return (
    <>
      <div className="spread">
        <h2>
          Execution time <small>#{row.id}</small>
        </h2>
        <Status value={row.status} />
      </div>
      <div className="ps-impact">
        <strong>{ratio}</strong>
        <span>
          {row.change_pct > 0 ? '+' : ''}
          {row.change_pct.toFixed(2)}% time
        </span>
      </div>
      <div className="ps-caption">
        Student {m.student} · {m.rows.toLocaleString('en-US')} rows ·{' '}
        {m.change === 'add' ? 'Added' : 'Removed'} email index on a copy
      </div>
      {[left, right].map((v, i) => (
        <div key={i} className="ps-metric">
          <div className="spread">
            <span>
              {i ? 'After' : 'Before'} <b>{v.Plan['Node Type']}</b>
            </span>
            <strong>{ms(v['Execution Time'])}</strong>
          </div>
          <div className="ps-track">
            <div
              style={{
                width: (100 * v['Execution Time']) / Math.max(a, b) + '%',
                background: i ? '#6545dc' : '#a9b3cc',
              }}
            />
          </div>
        </div>
      ))}
      <div className="ps-score">
        <Activity size={17} />
        Predicted regression risk <b>{(m.prediction.risk * 100).toFixed(1)}/100</b>
      </div>
      <p className="ps-caption">
        Random forest score from the estimated plans, calculated before timing. Higher scores mean
        higher test priority.
      </p>
      <div className="ps-links">
        <button
          onClick={() =>
            go(2, 'all', {
              before: { plan: m.estimate.Plan },
              after: { plan: right.PlanShift.estimate.Plan },
            })
          }
        >
          <GitCompareArrows size={15} />
          Compare plans
        </button>
        <button onClick={() => download(row)}>
          <Download size={15} />
          Save JSON
        </button>
      </div>
      <Advisor plans={[left,right]} />
      <details className="ps-details">
        <summary>All 10 timings &amp; plan details</summary>
        {[left, right].map((v, i) => (
          <div key={i}>
            <b>
              {i ? 'After' : 'Before'} · {v.Plan['Node Type']}
            </b>
            <p>{v.PlanShift.trials_ms.map(ms).join(' · ')}</p>
            <p>
              Estimated cost {v.Plan['Total Cost']} · Rows filtered{' '}
              {v.Plan['Rows Removed by Filter'] || 0} · Local buffer hits{' '}
              {v.Plan['Local Hit Blocks'] || 0}
            </p>
          </div>
        ))}
      </details>
    </>
  );
}
function History({ rows, open, active, busy, reload }) {
  const [term, setTerm] = useState(''),
    [filter, setFilter] = useState('all');
  const shown = rows.filter(
    (r) =>
      r.query_text.toLowerCase().includes(term.toLowerCase()) &&
      (filter === 'all' ||
        (filter === 'bench'
          ? r.measured
          : filter === 'other'
            ? !r.measured
            : r.status === 'Performance Regression')),
  );
  return (
    <section className="panel ps-history">
      <div className="ps-tools">
        <div>
          <h2>
            My query history <small>{shown.length}</small>
          </h2>
          <p className="ps-caption">Latest 100 records in this account</p>
        </div>
        <div className="actions">
          <label className="search">
            <Search size={16} />
            <input
              type="search"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              aria-label="Search query history"
              placeholder="Find a query"
            />
          </label>
          <select
            className="secondary"
            aria-label="Filter query history"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">All records</option>
            <option value="bench">Benchmarks</option>
            <option value="other">Other records</option>
            <option value="reg">Regressions</option>
          </select>
          <button className="icon" aria-label="Refresh history" onClick={reload} disabled={busy}>
            <RefreshCw size={16} />
          </button>
        </div>
      </div>
      <AddTiming onSave={reload} busy={busy} />
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>SQL query</th>
              <th>Before</th>
              <th>After</th>
              <th>Outcome</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr className={r.id === active ? 'ps-active' : ''} key={r.id}>
                <td>#{r.id}</td>
                <td>
                  <details className="ps-sql">
                    <summary>{r.query_text}</summary>
                    <code>{r.query_text}</code>
                  </details>
                </td>
                <td>{ms(r.before_ms)}</td>
                <td>{ms(r.after_ms)}</td>
                <td>
                  <Status value={r.status} />
                </td>
                <td>
                  {r.measured ? (
                    <button className="ps-open" disabled={busy} onClick={() => open(r.id)}>
                      View run <ArrowUpRight size={14} />
                    </button>
                  ) : (
                    'Timings only'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!shown.length && <p className="ps-none">No matching records.</p>}
    </section>
  );
}
export function Studio({ go }) {
  const [student, setStudent] = useState('50000'),
    [change, setChange] = useState('add'),
    [history, setHistory] = useState(null),
    [current, setCurrent] = useState(null),
    [busy, setBusy] = useState('Loading'),
    [error, setError] = useState('');
  const result = useRef();
  function showRun(row) {
    const settings = row.before.PlanShift;
    setStudent(String(settings.student));
    setChange(settings.change);
    setCurrent(row);
  }
  async function load(action, id) {
    setBusy(action);
    setError('');
    let saved = null;
    try {
      if (action === 'Run') {
        saved = await request('runs', { student: Number(student), change });
        showRun(saved);
      }
      if (action !== 'View') {
        const data = await request('history');
        setHistory(data);
        const first = data.rows.find((r) => r.measured);
        if (action === 'Loading' && first) showRun(await request('runs/' + first.id));
      } else showRun(await request('runs/' + id));
      if (action === 'View' || (action === 'Run' && window.innerWidth < 851))
        requestAnimationFrame(() =>
          result.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        );
    } catch (e) {
      setError(
        (saved ? 'Saved run #' + saved.id + '. History refresh failed. ' : '') +
          (e instanceof TypeError
            ? (isCloud ? 'Unable to reach the service. Retry shortly.' : 'Studio is offline. Start the local Python server and refresh.')
            : e.message),
      );
    } finally {
      setBusy('');
    }
  }
  useEffect(() => {
    load('Loading');
  }, []);
  return (
    <div className="ps-live">
      <div className="heading">
        <div>
          <h1>Index benchmark</h1>
          <p>Compare the same email lookup with and without a PostgreSQL index.</p>
        </div>
        <div className="ps-live-db">
          <Database size={15} />
          {history
            ? 'PostgreSQL ' + history.postgres + (isCloud ? ' · cloud' : ' · local')
            : busy
              ? 'Connecting…'
              : 'Check connection'}
        </div>
      </div>
      {error && (
        <div className="ps-error" role="alert">
          <CircleAlert size={17} />
          <span>{error}</span>
          <button onClick={() => load('Loading')} disabled={!!busy}>
            Reconnect
          </button>
        </div>
      )}
      {history && <Summary totals={history.totals} />}
      <div className="ps-board">
        <form
          className="panel ps-form"
          onSubmit={(e) => {
            e.preventDefault();
            load('Run');
          }}
        >
          <h2>
            <FlaskConical size={18} />
            Test setup
          </h2>
          <label htmlFor="student">Student number</label>
          <input
            id="student"
            type="number"
            min="1"
            max="100000"
            step="1"
            required
            value={student}
            onChange={(e) => setStudent(e.target.value)}
            disabled={!!busy}
          />
          <code className="ps-code">
            <b>SELECT</b> * <b>FROM</b> demo_students
            <br />
            <b>WHERE</b> email = <em>'student{Number(student) || ''}@example.com'</em>
          </code>
          <div className="ps-lab">Index change</div>
          <div className="ps-switch">
            {['add', 'remove'].map((c) => (
              <button
                type="button"
                key={c}
                disabled={!!busy}
                aria-pressed={c === change}
                onClick={() => setChange(c)}
              >
                {c === 'add' ? 'Add index' : 'Remove index'}
              </button>
            ))}
          </div>
          <button className="primary ps-run" disabled={!!busy}>
            {busy === 'Run' ? (
              <>
                <LoaderCircle className="ps-spin" size={17} />
                Measuring…
              </>
            ) : (
              <>
                <Play size={16} fill="currentColor" />
                Run benchmark
              </>
            )}
          </button>
          <p className="ps-hint">
            <ShieldCheck size={16} />
            Uses temporary copies. The original index stays in place.
          </p>
        </form>
        <section className="panel ps-result" ref={result} aria-live="polite">
          {busy === 'Run' || busy === 'View' || !current ? (
            <>
              <div className="spread">
                <h2>Execution time</h2>
                <span className="ps-caption">Median of 5 runs</span>
              </div>
              <div className="ps-empty">
                <Illustration />
                <h2>
                  {busy === 'Run'
                    ? 'Measuring both query plans…'
                    : busy
                      ? 'Loading benchmarks…'
                      : 'Ready for your first run'}
                </h2>
                <p>
                  PlanShift scores both plans, warms up each lookup once and times it five times.
                  Each click saves one comparison.
                </p>
              </div>
            </>
          ) : (
            <>
              {(Number(student) !== current.before.PlanShift.student ||
                change !== current.before.PlanShift.change) && (
                <p className="ps-caption" role="status">
                  Showing saved run #{current.id}. Run the benchmark to test your new settings.
                </p>
              )}
              <Result row={current} go={go} />
            </>
          )}
        </section>
      </div>
      {history && (
        <History
          rows={history.rows}
          active={current?.id}
          open={(id) => load('View', id)}
          busy={!!busy}
          reload={() => load('Refresh')}
        />
      )}
      <div className="ps-foot">
        <span>Have two EXPLAIN JSON plans from another database?</span>
        <button onClick={() => go(2)}>
          Open Plan lab <ArrowRight size={15} />
        </button>
      </div>
    </div>
  );
}
