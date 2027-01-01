import forest from '../../artifacts/forest.json' with { type: 'json' };

export function root(input) {
  let p = Array.isArray(input) && input.length === 1 ? input[0] : input;
  if (p && Object.hasOwn(p, 'Plan')) p = p.Plan;
  if (!p || typeof p !== 'object' || Array.isArray(p))
    throw Error('Expected one EXPLAIN JSON document per plan.');
  return p;
}

function flatten(input) {
  const top = root(input),
    ops = new Map(forest.ops.map((x) => [x, 0]));
  const stack = [[top, 1]];
  let depth = 0,
    largest = 0,
    total = 0,
    count = 0;
  const fields = (node) =>
    forest.fields.map((key, i) => {
      const value = Object.hasOwn(node, key) ? node[key] : i < 2 ? undefined : 0;
      if (!Number.isFinite(value) || value < 0 || value > 1e30)
        throw Error('Missing or invalid ' + key + '. Use EXPLAIN with costs enabled.');
      return value;
    });
  while (stack.length) {
    const [node, level] = stack.pop();
    if (level > 64 || ++count > 1000) throw Error('Each plan is limited to 64 levels and 1,000 nodes.');
    const op = node?.['Node Type'];
    if (typeof op !== 'string' || !op.trim()) throw Error('Each node needs a Node Type.');
    for (const key of ['Relation Name', 'Index Name', 'Filter']) {
      if (Object.hasOwn(node, key) && typeof node[key] !== 'string')
        throw Error(key + ' must be text. Paste the original EXPLAIN JSON.');
    }
    const rows = fields(node)[1];
    depth = Math.max(depth, level);
    largest = Math.max(largest, rows);
    total += rows;
    if (ops.has(op)) ops.set(op, ops.get(op) + 1);
    if ('Plans' in node) {
      if (!Array.isArray(node.Plans) || node.Plans.length > 1000)
        throw Error('Plans must be an array of up to 1,000 nodes.');
      for (const kid of node.Plans) stack.push([kid, level + 1]);
    }
  }
  return [...fields(top), count, depth, largest, total, ...ops.values()];
}

export function analyze(before, after) {
  const a = flatten(before),
    b = flatten(after);
  const v = [...a, ...b, ...a.map((x, i) => Math.log1p(b[i]) - Math.log1p(x))].map(Math.fround);
  let sum = 0;
  for (const tree of forest.trees) {
    let n = tree[0];
    while (n.length !== 1) n = tree[v[n[0]] <= n[1] ? n[2] : n[3]];
    sum += n[0];
  }
  const names = [...forest.fields, 'nodes', 'depth', 'largest rows', 'sum rows', ...forest.ops];
  const changes = [...forest.ops.map((_, i) => i + 8), 0, 1, 4, 5]
    .filter((i) => a[i] !== b[i])
    .map((i) => names[i] + ' ' + a[i] + ' → ' + b[i]);
  if (!changes.length) changes.push('No change in tracked operators or root estimates');
  return { risk: sum / forest.trees.length, changes };
}
