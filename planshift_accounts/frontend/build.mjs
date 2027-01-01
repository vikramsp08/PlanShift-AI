import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const read = (file) => readFileSync(file, 'utf8');
const result = await build({
  entryPoints: ['src/main.jsx'],
  bundle: true,
  write: false,
  minify: true,
  target: 'es2020',
  legalComments: 'inline',
  define: { 'process.env.NODE_ENV': '"production"' },
});
const code = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const font = readFileSync(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
).toString('base64');
const notices = ['@fontsource-variable/inter', 'react', 'react-dom', 'scheduler', 'lucide-react']
  .map((pkg) => read('node_modules/' + pkg + '/LICENSE'))
  .join('\n');
const page = `<!doctype html><html lang="en" data-mode="offline"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>PlanShift · SQL Performance Lab</title><style>/* ${notices.replaceAll('*/', '* /')} */
@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900;font-display:swap}
${read('src/style.css')}</style>
</head><body><div id="root"></div><script>${code}</script></body></html>`;
writeFileSync('../PlanShift.html', page);
console.log('Built PlanShift.html', page.length, 'bytes');
