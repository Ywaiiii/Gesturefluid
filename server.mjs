import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const BASE_PORT = Number(process.env.PORT) || 8123;
const MAX_TRIES = 10;
const ARGS = new Set(process.argv.slice(2));
const WANT_OPEN = ARGS.has('--open');
const NO_BROWSER = ARGS.has('--no-open') || !!process.env.NO_OPEN;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const clients = new Set();
let exitTimer = 0;
const EXIT_GRACE_MS = 5000;

function scheduleAutoExit() {
  if (exitTimer) return;
  exitTimer = setTimeout(() => {
    exitTimer = 0;
    if (clients.size > 0) return;
    console.log('所有页面已关闭，服务自动退出');
    server.close(() => process.exit(0));
    server.closeIdleConnections?.();
    setTimeout(() => process.exit(0), 1500).unref();
  }, EXIT_GRACE_MS);
}

function cancelAutoExit() {
  if (exitTimer) {
    clearTimeout(exitTimer);
    exitTimer = 0;
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/__ping') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
        'X-Gesture-Fluid': '1',
      });
      res.end();
      return;
    }
    if (url.pathname === '/__events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
      });
      res.write('retry: 2000\n\n');
      clients.add(res);
      cancelAutoExit();
      const drop = () => {
        if (!clients.delete(res)) return;
        if (clients.size === 0) scheduleAutoExit();
      };
      req.on('close', drop);
      res.on('error', drop);
      return;
    }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';
    const file = normalize(join(ROOT, pathname));
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }
    const data = await readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

function openBrowser(url) {
  if (process.env.NO_OPEN) return;
  try {
    let child;
    if (process.platform === 'win32') {
      child = spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', windowsHide: true, detached: true });
    } else if (process.platform === 'darwin') {
      child = spawn('open', [url], { stdio: 'ignore', detached: true });
    } else {
      child = spawn('xdg-open', [url], { stdio: 'ignore', detached: true });
    }
    child.on('error', () => {});
    child.unref();
  } catch {}
}

async function isOurServer(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/__ping`, { signal: AbortSignal.timeout(800) });
    return res.ok && res.headers.get('x-gesture-fluid') === '1';
  } catch {
    return false;
  }
}

function listen(port, remaining) {
  const onError = async (err) => {
    server.removeListener('listening', onListening);
    if (err.code === 'EADDRINUSE') {
      if (await isOurServer(port)) {
        const url = `http://localhost:${port}`;
        console.log(`手势流体已经在运行： ${url}`);
        if (WANT_OPEN && !NO_BROWSER) openBrowser(url);
        process.exit(0);
      }
      if (remaining > 0) {
        listen(port + 1, remaining - 1);
        return;
      }
    }
    console.error('启动失败：', err.message);
    process.exit(1);
  };
  const onListening = () => {
    server.removeListener('error', onError);
    server.on('error', (err) => console.error(err));
    const url = `http://localhost:${port}`;
    console.log('');
    console.log('  手势流体已启动');
    console.log(`  地址： ${url}`);
    console.log('  关闭所有页面后服务会自动退出；也可以双击 scripts\\stop.bat 立即停止');
    console.log('');
    if (!NO_BROWSER) openBrowser(url);
  };
  server.once('error', onError);
  server.once('listening', onListening);
  server.listen(port, '127.0.0.1');
}

listen(BASE_PORT, MAX_TRIES);
