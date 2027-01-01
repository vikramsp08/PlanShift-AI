import rows from '../../artifacts/holdout.json' with { type: 'json' };
import report from '../../artifacts/report.json' with { type: 'json' };
export { rows, report };
export const rf = 'Random forest',
  cost = 'Cost ratio';
export const n = rows.length,
  models = Object.keys(report.models).filter((m) => m !== cost);
export const percent = (q, places = 1) => (q * 100).toFixed(places).replace(/\.0$/, '') + '%';
export const formatMS = (v) => v.toFixed(3);
export const times = (r) => r.after.ms / Math.max(0.001, r.before.ms);
export const ratio = (r) => times(r).toFixed(times(r) >= 10 ? 1 : 2) + '×';
export function byModel(model) {
  const order = [...rows].sort((a, b) => b.scores[model] - a.scores[model] || a.id.localeCompare(b.id));
  const counts = [0];
  order.forEach((r) => counts.push(counts.at(-1) + Number(r.regressed)));
  return { order, counts };
}
export const baseline = byModel(cost);
export function csv(items, model) {
  const lines = [
    [
      'pair_id',
      'query_family',
      'change',
      'model',
      'risk_score',
      'before_ms',
      'after_ms',
      'measured_slowdown',
      'regression',
      'sql',
    ],
  ];
  items.forEach((r) =>
    lines.push([
      r.id,
      r.title,
      r.change,
      model,
      r.scores[model].toFixed(6),
      r.before.ms,
      r.after.ms,
      times(r).toFixed(4),
      Number(r.regressed),
      r.sql,
    ]),
  );
  const data = lines
    .map((line) => line.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','))
    .join('\r\n');
  const url = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8;' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'planshift-' + items.length + '-pairs.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
