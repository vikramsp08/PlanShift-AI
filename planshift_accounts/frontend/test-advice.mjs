import assert from 'node:assert/strict';
import { rows } from './src/data.js';
import { advice } from './src/advice.js';
for (const r of rows) assert.ok(advice([r.before.plan, r.after.plan]).actions.length > 0);
const row = rows.find((r) => r.id === 'H-001');
const plans = [row.before.plan, row.after.plan];
const out = advice(plans);
console.log(out);
assert.match(out.actions.join(' '), /agent_id, day DESC/);
assert.match(advice(plans.reverse()).title, /index benefit/);
const node = (type, name) => ({ 'Node Type': type, 'Relation Name': name });
assert.match(
  advice([node('Index Scan', 'ps_indexed'), node('Seq Scan', 'ps_plain')]).title,
  /demo_students/,
);
assert.doesNotMatch(advice([node('Index Scan', 'a'), node('Seq Scan', 'b')]).title, /lookup/);
console.log('All ' + rows.length + ' pairs passed.');
