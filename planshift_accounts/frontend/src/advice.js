import { root } from './inference.js';
function walk(node) {
  return [node, ...(node.Plans || []).flatMap(walk)];
}
const kind = (n) => n['Node Type'];
function table(n) {
  const name = n['Relation Name'];
  if (typeof name !== 'string') return null;
  return ['ps_plain', 'ps_indexed'].includes(name) ? 'demo_students' : name;
}
function index(n) {
  return ['Index Scan', 'Index Only Scan', 'Bitmap Heap Scan'].includes(kind(n));
}
export function advice(plans) {
  const [a, b] = plans.map(root);
  const left = walk(a),
    right = walk(b);
  const old = left.filter(index),
    now = right.filter(index);
  const seq = right.find(
    (n) =>
      kind(n) === 'Seq Scan' &&
      table(n) &&
      old.some((x) => table(x) === table(n)) &&
      !now.some((x) => table(x) === table(n)),
  );
  const gain = now.find(
    (n) =>
      table(n) &&
      left.some((x) => kind(x) === 'Seq Scan' && table(x) === table(n)) &&
      !right.some((x) => kind(x) === 'Seq Scan' && table(x) === table(n)),
  );
  const added = (op) =>
    right.filter((n) => kind(n) === op).length > left.filter((n) => kind(n) === op).length;
  const actions = [];
  let title = 'Verify with representative inputs';
  if (seq) {
    const name = table(seq),
      previous = old.find((x) => table(x) === name);
    const idx = walk(previous).find((n) => typeof n['Index Name'] === 'string')?.['Index Name'];
    title = 'Check the lookup on ' + name;
    actions.push(
      'The new plan scans ' +
        name +
        ' sequentially. Check whether ' +
        (idx ? 'the previous index ' + idx : 'the previous index') +
        ' is still available and matches the filter.',
    );
    const hasOwnerSort =
      name === 'tickets' &&
      /\bagent_id\s*=/.test(String(seq.Filter)) &&
      right.some((n) => kind(n) === 'Sort' && n['Sort Key']?.[0] === 'day DESC') &&
      kind(b) === 'Limit';
    if (hasOwnerSort)
      actions.push(
        'On a test copy, compare the original agent_id index with (agent_id, day DESC). The second option may also avoid sorting for the latest tickets.',
      );
    else if (name === 'demo_students' && /\bemail\b/.test(String(seq.Filter)))
      actions.push(
        'Repeat Add index for the same student number. Compare the median time and rows filtered on both copies.',
      );
    else
      actions.push(
        'On a test copy, restore the previous index and repeat the lookup. A broad filter can still favor a sequential scan.',
      );
  } else if (gain) {
    title = 'Verify the index benefit on ' + table(gain);
    actions.push(
      'An index now replaces a sequential scan. Repeat the test for common and rare values, then check the extra storage and write cost.',
    );
  } else if (added('Nested Loop')) {
    title = 'Inspect the new nested loop';
    actions.push(
      'Compare estimated and actual outer rows. Check repeated lookups on the inner join key before testing an index.',
    );
  } else if (added('Sort')) {
    title = 'Inspect the new sort';
    actions.push(
      'Check the sort key and temporary disk usage. Test whether an existing index can provide the requested order.',
    );
  } else if (b['Total Cost'] > a['Total Cost'] * 2) {
    title = 'Review the higher planner cost';
    actions.push(
      'Compare row estimates with observed rows on a test copy. Check whether the statistics are current before changing indexes.',
    );
  } else {
    actions.push(
      'These plans do not point to a specific index change. Compare buffer reads, cache state and concurrent load before changing the schema.',
    );
  }
  if (!gain && added('Sort') && !title.includes('sort'))
    actions.push('A new sort appeared. Check the sort key and whether the sort spills to disk.');
  return { title, actions };
}
