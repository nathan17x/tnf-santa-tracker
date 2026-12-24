import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { demoIndex, demoDocument } from './lib/demo.js';

const root = import.meta.dirname;
const config = JSON.parse(await readFile(path.join(root, 'config.json'), 'utf8'));
const port = Number(process.env.PORT ?? config.port);

// The data source picked on /admin is remembered here and wins over config.json.
const SOURCES = ['demo', 'norad'];
const sourceFile = path.join(root, '.cache', 'source');
const savedSource = await readFile(sourceFile, 'utf8').catch(() => null);
let source = process.env.SOURCE ?? (SOURCES.includes(savedSource) ? savedSource : config.source);
if (!SOURCES.includes(source)) throw new Error(`Unknown source "${source}" (use "demo" or "norad")`);

const NORAD = 'https://route.noradsanta.org/';
const TILES = 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/BlueMarble_ShadedRelief_Bathymetry/default/500m/';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
};

async function download(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res;
}

// NORAD publishes JSONP: addCZMLData([...]);  The JSON is parsed, never executed.
const feedCache = new Map();
const INDEX_TTL = 60_000;
async function noradDocument(name) {
  const cached = feedCache.get(name);
  if (cached && (name !== 'Santa.js' || Date.now() - cached.time < INDEX_TTL)) return cached.data;
  try {
    const text = await (await download(NORAD + name)).text();
    const data = JSON.parse(text.slice(text.indexOf('(') + 1, text.lastIndexOf(')')));
    feedCache.set(name, { data, time: Date.now() });
    return data;
  } catch (err) {
    console.error(`[feed] ${name}: ${err.message}${cached ? ' (serving last good copy)' : ''}`);
    if (cached) return cached.data;
    throw err;
  }
}

async function feed(name, time) {
  if (source === 'norad') return noradDocument(name);
  return name === 'Santa.js' ? demoIndex(time) : demoDocument(name);
}

async function setSource(next) {
  if (next === 'norad') await noradDocument('Santa.js'); // refuse to go live if the feed is unreachable
  await mkdir(path.dirname(sourceFile), { recursive: true });
  await writeFile(sourceFile, next);
  source = next;
  console.log(`[admin] source is now ${source}`);
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) if ((body += chunk).length > 1000) throw new Error('Request too large');
  return JSON.parse(body);
}

// Close-up NASA imagery, kept on disk after first use. A few requests at a time.
const MAX_DOWNLOADS = 6;
let active = 0;
const queue = [];
async function downloadTile(url) {
  if (active >= MAX_DOWNLOADS) await new Promise(resolve => queue.push(resolve));
  else active++;
  try {
    try { return await (await download(url)).arrayBuffer(); }
    catch { return await (await download(url)).arrayBuffer(); } // one retry
  } finally {
    if (queue.length) queue.shift()(); else active--;
  }
}

async function tile(level, row, col) {
  const file = path.join(root, '.cache', 'tiles', `${level === 6 ? '' : `${level}_`}${row}_${col}.jpg`);
  try { return await readFile(file); } catch { /* not cached yet */ }
  const data = Buffer.from(await downloadTile(`${TILES}${level}/${row}/${col}.jpeg`));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, data);
  return data;
}

function send(res, status, body, type, cache = 'no-cache') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': cache }).end(body);
}
const sendJson = (res, data) => send(res, 200, JSON.stringify(data), TYPES['.json'], 'no-store');

async function sendFile(res, base, name) {
  const file = path.resolve(base, name);
  if (!file.startsWith(base + path.sep)) return send(res, 404, 'Not found', 'text/plain');
  send(res, 200, await readFile(file), TYPES[path.extname(file)] ?? 'application/octet-stream');
}

http.createServer(async (req, res) => {
  try {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    const url = decodeURIComponent(pathname);
    let m;
    if (url === '/api/status') {
      const { port: _, ...display } = config;
      return sendJson(res, { ...display, source, now: Date.now() });
    }
    if (url === '/api/source' && req.method === 'POST') {
      // Requiring JSON stops other websites from posting here through someone's browser.
      if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, 'JSON only', 'text/plain');
      const { source: next } = await readJson(req).catch(() => ({}));
      if (!SOURCES.includes(next)) return send(res, 400, 'Unknown source', 'text/plain');
      await setSource(next);
      return sendJson(res, { source });
    }
    if (url === '/admin') return await sendFile(res, path.join(root, 'public'), 'admin.html');
    if ((m = /^\/feed\/([\w-]+\.js)$/.exec(url))) {
      const data = await feed(m[1], Number(searchParams.get('t')) || Date.now());
      return data ? sendJson(res, data) : send(res, 404, 'Not found', 'text/plain');
    }
    if ((m = /^\/tiles\/([67])\/(\d{1,2})\/(\d{1,3})$/.exec(url))) {
      return send(res, 200, await tile(Number(m[1]), Number(m[2]), Number(m[3])), 'image/jpeg', 'max-age=604800');
    }
    if (url.startsWith('/vendor/')) return await sendFile(res, path.join(root, 'node_modules'), url.slice(8));
    return await sendFile(res, path.join(root, 'public'), url === '/' ? 'index.html' : url.slice(1));
  } catch (err) {
    const missing = err.code === 'ENOENT' || err.code === 'EISDIR';
    if (!missing) console.error(`[server] ${req.url}: ${err.message}`);
    if (!res.headersSent) send(res, missing ? 404 : 502, missing ? 'Not found' : 'Upstream error', 'text/plain');
  }
}).listen(port, () => console.log(`Santa Tracker (${source} data): http://localhost:${port}`));
