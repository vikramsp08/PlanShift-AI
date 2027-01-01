import assert from 'node:assert/strict';
import { analyze } from './src/inference.js';
import { rows, report, byModel, rf } from './src/data.js';
for (const row of rows) {
  const p = analyze(row.before.plan, row.after.plan);
  assert.ok(Math.abs(p.risk - row.scores[rf]) < 1e-9, 'Prediction mismatch ' + row.id);
}
for (const [name, metrics] of Object.entries(report.models)) {
  const { counts } = byModel(name);
  for (const m of metrics.budgets) assert.equal(counts[m.k], m.hits);
}
assert.throws(() => analyze([], {}));
for (const name of ['Relation Name', 'Index Name', 'Filter']) {
  const plan = { 'Node Type': 'Seq Scan', 'Total Cost': 10, 'Plan Rows': 1 };
  for (const value of [{}, [], 13, null]) {
    const nested = { ...plan, Plans: [{ ...plan, [name]: value }] };
    assert.throws(() => analyze(nested, plan), /must be text/);
    assert.throws(() => analyze(plan, nested), /must be text/);
  }
}
assert.throws(() => analyze(rows[0].before.plan, { 'Node Type': 'Limit' }));
console.log('Checked all ' + rows.length + ' browser model scores, budget results and invalid inputs.');
