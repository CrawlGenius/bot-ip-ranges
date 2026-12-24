#!/usr/bin/env node
// Mirrors the public CrawlGenius Bot Registry (https://bots.crawlgenius.com) into plain files:
// one JSON and one TXT per crawler, plus snippets ready to paste into nginx, Caddy, Cloudflare and ipset.
// Zero dependency, Node 20+. Run: node generate.mjs [outDir]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const API = process.env.REGISTRY_URL || 'https://bots.crawlgenius.com';
const OUT = path.resolve(process.argv[2] || '.');
const UA = 'crawlgenius-bot-ip-ranges-mirror (+https://github.com/CrawlGenius/bot-ip-ranges)';

async function getJson(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

async function previous(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return null; }
}

const ident = (slug) => slug.replace(/[^a-z0-9]+/g, '_');
const sortCidrs = (list) => [...new Set(list)].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

function files(bot) {
  const { slug, name, operator, source, cidrs } = bot;
  const head = `${name} (${operator}), ${cidrs.length} ranges. Source: ${source}. Registry: ${API}/bot/${slug}`;
  return {
    [`txt/${slug}.txt`]: cidrs.join('\n') + '\n',
    [`nginx/${slug}.conf`]:
      `# ${head}\n# include in the http block, then: if ($is_${ident(slug)} = 0) { ... }\n` +
      `geo $is_${ident(slug)} {\n    default 0;\n${cidrs.map((c) => `    ${c} 1;`).join('\n')}\n}\n`,
    [`caddy/${slug}.caddy`]:
      `# ${head}\n# import inside a site block, then use the matcher @${ident(slug)}\n` +
      `@${ident(slug)} remote_ip ${cidrs.join(' ')}\n`,
    [`cloudflare/${slug}.txt`]: `(ip.src in {${cidrs.join(' ')}})\n`,
    [`ipset/${slug}.ipset`]:
      ['inet', 'inet6'].map((family) => {
        const part = cidrs.filter((c) => c.includes(':') === (family === 'inet6'));
        if (!part.length) return '';
        const set = `${ident(slug)}_${family === 'inet6' ? 'v6' : 'v4'}`;
        return `create ${set} hash:net family ${family} -exist\n${part.map((c) => `add ${set} ${c} -exist`).join('\n')}\n`;
      }).join(''),
  };
}

const index = await getJson(`${API}/v1/bots`);
if (!Array.isArray(index.bots) || index.bots.length === 0) throw new Error('empty registry answer: nothing written');

const summary = [];
const problems = [];
for (const entry of index.bots) {
  if (!entry.verifiableByIp) continue;
  const jsonFile = path.join(OUT, 'json', `${entry.slug}.json`);
  const before = await previous(jsonFile);
  let detail;
  try {
    detail = (await getJson(`${API}/v1/bots/${entry.slug}`)).bot;
  } catch (err) {
    problems.push(`${entry.slug}: ${err.message}`);
    if (before) summary.push(before);
    continue;
  }
  const cidrs = sortCidrs(detail.cidrs || []);
  // A list that empties, or a source the registry could not read, never replaces a good file.
  if (cidrs.length === 0 || detail.status !== 'ok') {
    problems.push(`${entry.slug}: status ${detail.status}, ${cidrs.length} ranges, previous file kept`);
    if (before) summary.push(before);
    continue;
  }
  const bot = {
    slug: entry.slug,
    name: entry.name,
    operator: entry.operator,
    purpose: entry.purpose,
    types: entry.types,
    userAgents: entry.userAgents,
    source: detail.url || entry.source,
    sourceUpdatedAt: detail.creationTime || entry.sourceUpdatedAt || null,
    ranges: cidrs.length,
    cidrs,
  };
  const out = { [`json/${entry.slug}.json`]: JSON.stringify(bot, null, 2) + '\n', ...files(bot) };
  for (const [rel, body] of Object.entries(out)) {
    const file = path.join(OUT, rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }
  summary.push(bot);
}

if (summary.length === 0) throw new Error('no crawler written');
summary.sort((a, b) => a.slug.localeCompare(b.slug));
// No timestamp in the files: a day with no change in any list makes no commit.
await writeFile(
  path.join(OUT, 'all.json'),
  JSON.stringify({ registry: API, crawlers: summary.map(({ cidrs, ...rest }) => rest) }, null, 2) + '\n',
);
await writeFile(path.join(OUT, 'all.txt'), sortCidrs(summary.flatMap((b) => b.cidrs)).join('\n') + '\n');

console.log(`${summary.length} crawlers, ${summary.reduce((n, b) => n + b.ranges, 0)} ranges`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
