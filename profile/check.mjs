// Checks every card: the SVG must parse and rasterise, and must not use anything GitHub blocks.
// Writes profile/preview.html to look at all cards in light and dark at README width.
// Usage: node profile/check.mjs [--png <dir>]  (--png also saves a PNG of each card's resting state)
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, 'cards');
const pngIdx = process.argv.indexOf('--png');
const pngDir = pngIdx > 0 ? process.argv[pngIdx + 1] : null;
if (pngDir) await mkdir(pngDir, { recursive: true });

let failed = 0;
const files = (await readdir(dir)).filter((f) => f.endsWith('.svg')).sort();
for (const f of files) {
  const svg = await readFile(join(dir, f), 'utf8');
  const problems = [];
  if (/<script|on\w+="|<foreignObject|href="http/i.test(svg)) problems.push('uses script, events, foreignObject or outside files');
  if (!/<title>/.test(svg) || !/aria-label="/.test(svg)) problems.push('missing title/aria-label');
  try {
    const img = sharp(Buffer.from(svg));
    const meta = await img.metadata();
    if (!meta.width) problems.push('no width');
    if (pngDir) await img.png().toFile(join(pngDir, f.replace('.svg', '.png')));
  } catch (e) {
    problems.push(`does not render: ${e.message}`);
  }
  const kb = (Buffer.byteLength(svg) / 1024).toFixed(0);
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${f} (${kb} KB)${problems.length ? ` - ${problems.join('; ')}` : ''}`);
  failed += problems.length ? 1 : 0;
}

// Local preview at GitHub's README width (~830px content column), light and dark side by side.
const readme = await readFile(join(here, '..', 'README.md'), 'utf8');
const body = readme.replace(/<!--.*?-->/s, '');
const page = (scheme) => `<section class="${scheme}"><h2>${scheme}</h2><div class="col">${scheme === 'dark'
  ? body.replace(/<picture><source media="\(prefers-color-scheme: dark\)" srcset="([^"]+)"><img src="[^"]+"/g, '<picture><img src="../$1"')
  : body.replace(/<source[^>]*>/g, '').replace(/src="profile\//g, 'src="../profile/')}</div></section>`;
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Profile preview</title><style>
body{margin:0;font-family:system-ui;display:flex;flex-wrap:wrap;gap:0}
section{flex:1 1 880px;padding:24px 0}
.light{background:#ffffff;color:#1f2328}.dark{background:#0d1117;color:#e6edf3}
h2{margin:0 0 12px;text-align:center;font-weight:500;font-size:14px;opacity:.6}
.col{width:830px;max-width:100%;margin:0 auto;text-align:center}
.col img{max-width:100%;margin:2px 0}
</style></head><body>${page('light')}${page('dark')}</body></html>`;
await writeFile(join(here, 'preview.html'), html.replace(/src="\.\.\/profile\//g, 'src="./'));
console.log(`\n${files.length - failed}/${files.length} cards ok. Preview: ${join(here, 'preview.html')}`);
process.exit(failed ? 1 : 0);
