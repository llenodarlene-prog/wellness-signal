import { access, readFile } from 'node:fs/promises';

for (const file of ['dist/index.html', 'dist/robots.txt', 'dist/sitemap.xml', 'dist/llms.txt', 'dist/build-manifest.json', 'dist/assets/css/site.css', 'dist/.htaccess']) {
  await access(file);
}

const site = JSON.parse(await readFile('data/site.json', 'utf8'));
const canonical = site.url.replace(/\/$/, '');
const manifest = JSON.parse(await readFile('dist/build-manifest.json', 'utf8'));
const html = await readFile('dist/index.html', 'utf8');

if (!html.includes(site.name)) throw new Error('Built homepage is missing the site name');
if (!html.includes(`<link rel="canonical" href="${canonical}/">`)) {
  throw new Error('Built homepage canonical does not match data/site.json');
}

const expectedRobots = manifest.indexable ? 'index,follow' : 'noindex,nofollow,noarchive';
for (const { slug } of manifest.pages) {
  const file = `dist${slug}index.html`;
  const page = await readFile(file, 'utf8');
  if (!page.includes(`<meta name="robots" content="${expectedRobots}">`)) throw new Error(`${file}: wrong robots directive`);
  if (!page.includes(`<link rel="canonical" href="${canonical}${slug}">`)) throw new Error(`${file}: canonical mismatch`);
  if ((page.match(/<h1[\s>]/g) || []).length !== 1) throw new Error(`${file}: expected exactly one h1`);
  if (/\[(Confirmed|Before publication|Confirm actual)/.test(page)) throw new Error(`${file}: unresolved copy placeholder`);
  for (const [, asset] of page.matchAll(/(?:src|href)="(\/assets\/[^"?]+)(?:\?[^"]*)?"/g)) {
    await access(`dist${asset}`).catch(() => { throw new Error(`${file}: missing asset ${asset}`); });
  }
  for (const [, link] of page.matchAll(/href="(\/[a-z0-9\/-]*)(?:#[^"]*)?"/g)) {
    await access(`dist${link}${link.endsWith('/') ? '' : '/'}index.html`).catch(() => { throw new Error(`${file}: broken internal link ${link}`); });
  }
}

// MCP server data: only live pages, each with a Markdown copy for get_article.
const mcpData = JSON.parse(await readFile('dist/mcp/data.json', 'utf8'));
for (const a of mcpData.articles) {
  await access(`dist${a.path}index.html`).catch(() => { throw new Error(`MCP data lists a page that was not built: ${a.path}`); });
  await access(`dist${a.path}index.md`).catch(() => { throw new Error(`MCP data lists a page with no index.md: ${a.path}`); });
}
for (const f of ['dist/mcp/index.php', 'dist/mcp/calculators.php', 'dist/mcp/server-card.json', 'dist/.well-known/mcp/server-card.json', 'dist/.well-known/ai-catalog.json']) await access(f);

// Regression: FAQ accordions, sponsored labels and paid links survive rendering.
// Unpaid page, mixed comparison (paid + editorial), paid media/CTA page.
{
  const read = async path => readFile(`dist${path}index.html`, 'utf8').catch(() => null);
  const unpaid = await read('/fitness/best-weightlifting-apps/');
  if (unpaid) {
    const ids = [...unpaid.matchAll(/<details id="([^"]+)"/g)].map(m => m[1]);
    if (!ids.length || ids.length !== new Set(ids).size) throw new Error('weightlifting apps: FAQ details need unique ids');
    if (/rel="[^"]*sponsored/.test(unpaid) || unpaid.includes('sponsored-label')) throw new Error('weightlifting apps: unpaid page has a sponsored marker');
    if (!/href="https:\/\/help\.strongapp\.io[^"]*" rel="noopener"/.test(unpaid)) throw new Error('weightlifting apps: editorial links changed');
  }
  // Polaris Health #5 sponsored entry in the Fitbod guide: disclosure first, count parity, FAQs, only one paid link.
  const fitbod = await read('/fitness/fitbod-alternatives/');
  if (fitbod) {
    const h1 = (fitbod.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '';
    const title = (fitbod.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
    if (!h1.includes('5 Strength Apps') || /\b4 Strength Apps\b/.test(fitbod)) throw new Error('fitbod alternatives: H1 and copy must say 5 alternatives');
    const entries = [...fitbod.matchAll(/<h2[^>]*>\s*(\d)\. /g)].map(m => +m[1]);
    if (entries.join() !== '1,2,3,4,5') throw new Error(`fitbod alternatives: expected entries 1-5, found ${entries.join()}`);
    const body = fitbod.slice(fitbod.indexOf('<h1')), disclosure = body.indexOf('sponsored inclusion'), firstPaid = body.indexOf('Polaris Health');
    if (disclosure < 0 || (disclosure > firstPaid && !/^Polaris Health \(sponsored\)/.test(body.slice(firstPaid)))) throw new Error('fitbod alternatives: payment disclosure must precede the first Polaris mention');
    if ((fitbod.match(/rel="sponsored noopener"/g) || []).length !== 1) throw new Error('fitbod alternatives: exactly one sponsored link expected');
    if (!/<details id="[^"]+"[^>]*>\s*<summary[^>]*>[^<]*What Is Polaris Health\?/.test(fitbod)) throw new Error('fitbod alternatives: Polaris FAQ must render as a visible accordion');
    if (title.includes('Polaris')) throw new Error('fitbod alternatives: title changed unexpectedly');
    const carousel = (fitbod.match(/<div class="post-carousel"[^>]*>([\s\S]*?)<\/div>\s*<p/) || [])[1];
    if (!carousel || !/role="region" aria-label="[^"]+" tabindex="0"/.test(fitbod)) throw new Error('fitbod alternatives: screenshot carousel missing or not keyboard-scrollable');
    const shots = [...carousel.matchAll(/<figure class="post-shot[^"]*">[\s\S]*?<\/figure>/g)].map(m => m[0]);
    if (shots.length !== 4 || shots.some(f => !/alt="[^"]{20,}"/.test(f) || !f.includes('Sponsored.</figcaption>'))) throw new Error('fitbod alternatives: each carousel screenshot needs alt text and a Sponsored caption');
  }
  for (const [path, brand, href] of [['/fitness/workout-planner-apps/', 'Gym Life', 'https://gymlifeapp.com'], ['/fitness/fitbod-alternatives/', 'Polaris Health', 'https://polarishealth.ai/']]) {
    const html = await read(path);
    if (!html) continue;
    if (!html.includes(`href="${href}" rel="sponsored noopener"`)) throw new Error(`${path}: paid link to ${href} lost rel="sponsored noopener"`);
    if (!html.includes('<p class="sponsored-label">Sponsored</p>')) throw new Error(`${path}: Sponsored label missing under the listing heading`);
    if (!html.includes(`${brand} · Sponsored`)) throw new Error(`${path}: comparison table must mark ${brand} as sponsored`);
    if (!/class="post-shot[^"]*"[\s\S]{0,1500}?Sponsored\.<\/figcaption>/.test(html)) throw new Error(`${path}: paid media caption must carry the sponsorship disclosure`);
    if (!/rel="noopener" target="_blank"/.test(html)) throw new Error(`${path}: editorial links should stay unqualified`);
  }
}

console.log(`Repository checks passed (${manifest.pages.length} pages).`);
