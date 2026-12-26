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
  // Polaris Health placement removed December 2026: the Fitbod guide is unpaid again.
  const fitbod = await read('/fitness/fitbod-alternatives/');
  if (fitbod && (/rel="[^"]*sponsored/.test(fitbod) || fitbod.includes('sponsored-label') || fitbod.includes('Polaris'))) throw new Error('fitbod alternatives: sponsored placement markers remain after removal');
  for (const [path, brand, href] of [['/fitness/workout-planner-apps/', 'Gym Life', 'https://gymlifeapp.com']]) {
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
