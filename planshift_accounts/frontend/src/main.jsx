import { hosted as isCloud } from './session.js';
import { Gate, UserControl } from './Account.jsx';
import { Studio } from './Studio.jsx';
import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  LayoutDashboard,
  ListFilter,
  GitCompareArrows,
  ChartNoAxesCombined,
  Database,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  BadgeCheck,
  Layers3,
  ArrowUpDown,
} from 'lucide-react';
import { rf, models, n, report, byModel, percent, formatMS, csv, times, ratio } from './data.js';
import { Chart, Budget } from './Coverage.jsx';
import { Lab, Drawer } from './Plans.jsx';
const live = document.documentElement.dataset.mode === 'api';
const landing = live ? 4 : 0;
const menu = live ? [4, 2, 0, 1, 3] : [0, 1, 2, 3];
const pages = [
  ['Demo study', LayoutDashboard],
  ['Demo queries', ListFilter],
  ['Plan lab', GitCompareArrows],
  ['Evaluation', ChartNoAxesCombined],
  ['Benchmark', Database],
];

function Header({ page, go, account, logout }) {
  return (
    <header>
      <div className="wrap head">
        <button className="brand" onClick={() => go(landing)}>
          <svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
            <path d="M2 24L18 16L34 24L18 33Z" fill="#3e2698" />
            <path
              d="M2 17.5L18 9L34 17.5L18 26Z"
              fill="#8c74fa"
              stroke="white"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M2 11L18 2.5L34 11L18 19.5Z"
              fill="#6644e1"
              stroke="white"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
          PlanShift
        </button>
        <nav>
          {menu.map((i) => {
            const [label, Icon] = pages[i];
            return (
              <button
                key={label}
                aria-current={i === page ? 'page' : undefined}
                onClick={() => go(i)}
              >
                <Icon size={17} />
                {label}
              </button>
            );
          })}
        </nav>
        {live ? (
          <UserControl account={account} logout={logout} />
        ) : (
          <span className="db">
            <Database size={16} /> Offline demo
          </span>
        )}
      </div>
    </header>
  );
}

function Picker({ value, change, options, label, Icon }) {
  return (
    <label className="picker">
      {Icon && <Icon size={16} />}
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </label>
  );
}
function Queue({ ordered, model, k, inspect, scope, setScope, full, openAll }) {
  const [term, setTerm] = useState(''),
    [page, setPage] = useState(0),
    [sort, setSort] = useState('risk');
  const selected = ordered.slice(0, k),
    rest = ordered.slice(k);
  const groups = {
    top: selected,
    missed: rest.filter((x) => x.regressed),
    all: ordered,
    caught: selected.filter((x) => x.regressed),
    untested: rest,
    false: selected.filter((x) => !x.regressed),
  };
  const filters = [
    ['top', 'Selected'],
    ['missed', 'Missed'],
    ['all', 'All pairs'],
    ['caught', 'Caught'],
    ['untested', 'Skipped'],
    ['false', 'False alarms'],
  ];
  const result = groups[scope].filter((r) =>
    [r.sql, r.id, r.title, r.change].join(' ').toLowerCase().includes(term.toLowerCase().trim()),
  );
  if (sort === 'time') result.sort((a, b) => times(b) - times(a));
  if (sort === 'after') result.sort((a, b) => b.after.ms - a.after.ms);
  const size = full ? 15 : 6,
    last = Math.max(0, Math.ceil(result.length / size) - 1),
    current = Math.min(last, page),
    start = current * size;
  function reset(fn) {
    return (v) => {
      setPage(0);
      fn(v);
    };
  }
  return (
    <section className="panel queue">
      <div className="tools">
        <h2>
          {full ? 'Query explorer' : 'Test queue'} <span>{result.length}</span>
        </h2>
        <div className="actions">
          <div className="search">
            <Search size={16} />
            <input
              type="search"
              value={term}
              onChange={(e) => reset(setTerm)(e.target.value)}
              aria-label="Search queries"
              placeholder="Search queries…"
            />
          </div>
          <Picker
            label="Filter queries"
            value={scope}
            change={reset(setScope)}
            options={filters.map(([key, name]) => [key, name + ' (' + groups[key].length + ')'])}
            Icon={ListFilter}
          />
          {full && (
            <Picker
              label="Sort by"
              value={sort}
              change={reset(setSort)}
              options={[
                ['risk', 'Highest risk'],
                ['time', 'Time ratio'],
                ['after', 'After time'],
              ]}
              Icon={ArrowUpDown}
            />
          )}
          <button
            className="secondary download"
            disabled={!result.length}
            onClick={() => csv(result, model)}
            title="Export filtered rows"
            aria-label="Export filtered rows"
          >
            <Download size={16} />
            {full ? 'Export CSV' : ''}
          </button>
        </div>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Query</th>
              <th>Index change</th>
              <th>Risk score</th>
              <th>Before</th>
              <th>After</th>
              <th>Time ratio</th>
              <th aria-label="View details" />
            </tr>
          </thead>
          <tbody>
            {result.slice(start, start + size).map((r) => (
              <tr key={r.id} onClick={() => inspect(r)}>
                <td>
                  <div className="query">
                    <span className="id">{r.id}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        inspect(r);
                      }}
                    >
                      {r.title}
                    </button>
                  </div>
                </td>
                <td>{r.change}</td>
                <td>
                  <div className="risk">
                    <div>
                      <i style={{ width: percent(r.scores[model], 2) }} />
                    </div>
                    {percent(r.scores[model])}
                  </div>
                </td>
                <td>{formatMS(r.before.ms)} ms</td>
                <td>{formatMS(r.after.ms)} ms</td>
                <td>
                  <span className={'pill ' + (r.regressed ? 'red' : times(r) < 1 ? 'green' : '')}>
                    {ratio(r)}
                  </span>
                </td>
                <td>
                  <ChevronRight size={16} color="#9095a6" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!result.length && (
        <div className="empty">
          No queries match this filter.{' '}
          <button
            onClick={() => {
              setTerm('');
              setScope('all');
              setPage(0);
            }}
          >
            Show all
          </button>
        </div>
      )}
      <div className="spread tail">
        {full ? (
          <small>
            {result.length ? start + 1 : 0}–{Math.min(start + size, result.length)} of{' '}
            {result.length} pairs
          </small>
        ) : (
          <button className="link" onClick={openAll}>
            Explore all queries
          </button>
        )}
        <div className="actions">
          <button
            className="icon"
            aria-label="Previous page"
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft size={17} />
          </button>
          <small>
            Page {current + 1} of {last + 1}
          </small>
          <button
            className="icon"
            aria-label="Next page"
            disabled={current >= last}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
    </section>
  );
}
function Evaluation({ k }) {
  return (
    <>
      <div className="heading">
        <div>
          <h1>Model evaluation</h1>
          <p>
            Same {report.testing} held-out pairs, same budget of {k} tests. Change the budget on
            Demo study.
          </p>
        </div>
      </div>
      <section className="panel evaluation">
        <h2>Ranking performance</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Method</th>
                <th>Caught</th>
                <th>Recall</th>
                <th>Precision</th>
                <th>Average precision</th>
                <th>ROC AUC</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(report.models).map(([model, metrics]) => {
                const hits = byModel(model).counts[k];
                return (
                  <tr key={model}>
                    <td>
                      <b>{model}</b>
                    </td>
                    <td>
                      {hits} / {report.positives}
                    </td>
                    <td>{percent(hits / report.positives)}</td>
                    <td>{percent(hits / k)}</td>
                    <td>{metrics.averagePrecision.toFixed(4)}</td>
                    <td>{metrics.rocAuc.toFixed(4)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="note">
          Recall measures the share of slowdowns found. Precision measures the share of selected
          tests that caught a slowdown. Average precision and ROC AUC evaluate the full ranking.
        </p>
      </section>
      <div className="two methods">
        <section className="panel">
          <h2>Experiment design</h2>
          <h3>Workloads</h3>
          <p>
            Generated data in PostgreSQL {report.postgres}. Storefront and Transit supplied{' '}
            {report.training} training pairs. Helpdesk supplied {n} test pairs across six index
            changes.
          </p>
          <h3>Measurements</h3>
          <p>
            We warmed each query once and recorded the median of {report.trials} runs per layout. A
            regression takes at least twice as long and adds at least 1 ms.
          </p>
          <h3>Baseline</h3>
          <p>
            Rank by (new estimated cost + 1) ÷ (old estimated cost + 1). Ties use the pair ID. The
            diagonal line shows expected recall for random selection.
          </p>
        </section>
        <section className="panel">
          <h2>What the results mean</h2>
          <h3>Inputs</h3>
          <p>
            The models see {report.features} features from plan trees, including scan counts,
            estimated rows and cost changes. Timings are used only to label outcomes.
          </p>
          <h3>Scoring</h3>
          <p>
            Plan lab uses the exported random forest. The comparison models were trained separately
            and scored offline. Scores help order tests and may be poorly calibrated.
          </p>
          <h3>Limits</h3>
          <p>
            These small workloads share query patterns and reuse measurements across comparisons.
            The results describe this experiment. Validate on your own workload before relying on
            the ranking.
          </p>
        </section>
      </div>
    </>
  );
}
function App({ account, logout }) {
  const [page, setPage] = useState(landing),
    [budget, setBudget] = useState(25),
    [model, setModel] = useState(rf);
  const [active, setActive] = useState(null),
    [seed, setSeed] = useState(null),
    [scope, setScope] = useState('top');
  const { order, counts } = useMemo(() => byModel(model), [model]);
  const k = Math.max(1, Math.floor((n * budget) / 100));
  function go(p, filter = p === 0 ? 'top' : 'all', example = null) {
    setScope(filter);
    setPage(p);
    setActive(null);
    setSeed(example);
    window.scrollTo(0, 0);
  }
  return (
    <>
      <Header page={page} go={go} account={account} logout={logout} />
      <main className="wrap">
        {page === 4 && <Studio go={go} />}
        {page < 2 && (
          <>
            <div className="heading">
              <div>
                <h1>{page ? 'Query explorer' : 'Regression overview'}</h1>
                <p>
                  Generated Helpdesk data <i /> {n} plan pairs <i /> {report.positives} measured
                  regressions
                </p>
              </div>
              <div className="actions">
                <Picker
                  label="Ranking model"
                  value={model}
                  change={setModel}
                  options={models.map((m) => [m, m])}
                  Icon={Layers3}
                />
                <button className="primary" onClick={() => go(2)}>
                  <GitCompareArrows size={17} />
                  Compare plans
                </button>
              </div>
            </div>
            {page === 0 && (
              <div className="overview">
                <Chart model={model} counts={counts} k={k} setBudget={setBudget} />
                <Budget
                  budget={budget}
                  setBudget={setBudget}
                  k={k}
                  hits={counts[k]}
                  go={(s) => go(1, s)}
                />
              </div>
            )}
            <Queue
              key={page}
              ordered={order}
              scope={scope}
              setScope={setScope}
              full={page === 1}
              model={model}
              k={k}
              openAll={() => go(1)}
              inspect={setActive}
            />
          </>
        )}
        {page === 2 && <Lab seed={seed} />}
        {page === 3 && <Evaluation k={k} />}
        {page === 4 ? (
          <footer>
            <BadgeCheck size={15} /> {isCloud ? 'Hosted connection' : 'Local connection'} <span>·</span> Temporary test tables{' '}
            <span>·</span> Median of 5 runs
          </footer>
        ) : (
          <footer>
            <BadgeCheck size={15} /> Measured on generated data <span>·</span> PostgreSQL{' '}
            {report.postgres} <span>·</span> Median of {report.trials} runs
          </footer>
        )}
      </main>
      {active && (
        <Drawer
          row={active}
          model={model}
          close={() => setActive(null)}
          openLab={(r) => go(2, 'all', r)}
        />
      )}
    </>
  );
}
createRoot(document.getElementById('root')).render(
  live ? <Gate>{(account, logout) => <App account={account} logout={logout} />}</Gate> : <App />,
);
