// Windows development launcher. No migrations or seeding during startup.
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const root = path.resolve(__dirname, '..');
process.chdir(root);
const env = fs.existsSync('.env') ? require('dotenv').parse(fs.readFileSync('.env')) : {};
const check = process.argv.includes('--check');
const preview = process.argv.includes('--preview') || env.NEXT_PUBLIC_DIRECTORY_MODE === 'preview' || !env.DATABASE_URL;
const home = 'http://localhost:3000/en';
const api = 'http://127.0.0.1:4000/api/v1';
const services = new Map();
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of services.values()) {
    if (child.pid && child.exitCode === null) {
      spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    }
  }
  process.exit(code);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

function start(name, folder, args, overrides) {
  console.log('Starting ' + name + '...');
  const child = spawn(process.execPath, args, {
    cwd: path.join(root, folder), stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'development', MYDOC_LOCAL: '1', ...overrides },
  });
  services.set(name, child);
  child.once('error', err => { console.error(name, err.message); stop(1); });
  child.once('exit', code => {
    if (!stopping) {
      console.error(name + ' stopped. See its output above.');
      stop(code || 1);
    }
  });
}

function buildIfNeeded(name) {
  const dir = name === 'shared' ? 'packages/shared' : 'apps/' + name;
  const output = dir + '/dist/' + (name === 'shared' ? 'index' : 'main') + '.js';
  const last = fs.statSync(output, { throwIfNoEntry: false })?.mtimeMs || 0;
  const inputs = [dir + '/package.json', dir + '/tsconfig.json', 'tsconfig.base.json', 'pnpm-lock.yaml'];
  for (const folder of new Set([dir + '/src', 'packages/shared/src'])) {
    for (const file of fs.readdirSync(folder, { recursive: true })) {
      if (file.endsWith('.ts') && !file.includes('__tests__')) inputs.push(path.join(folder, file));
    }
  }
  if (inputs.every(file => fs.statSync(file).mtimeMs <= last)) return;
  console.log('Building ' + name + '...');
  const result = spawnSync('cmd.exe', ['/d', '/c', 'pnpm.cmd', '--filter', '@adf/' + name, 'build'],
    { stdio: 'inherit', windowsHide: true });
  if (result.status !== 0) throw new Error('Could not build ' + name);
}

function available(port, host) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, host, () => server.close(() => resolve(true)));
  });
}

async function hasRedis() {
  if (env.DISABLE_REDIS === 'true' || env.DISABLE_QUEUES === 'true') return false;
  const Redis = require('ioredis');
  const redis = new Redis(env.REDIS_URL || 'redis://localhost:6379', {
    connectTimeout: 2000, commandTimeout: 3000, retryStrategy: () => null, maxRetriesPerRequest: 0,
  });
  redis.on('error', () => {});
  try { return await redis.ping() === 'PONG'; } catch { return false; }
  finally { redis.disconnect(); }
}

async function waitFor(url, name, timeout) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(Math.max(1, until - Date.now())) });
      const body = await response.text();
      if (response.ok && !body.includes('NEXT_HTTP_ERROR_FALLBACK;500')) return body;
      throw new Error(name + ' returned HTTP ' + response.status + '. Check the console and .env settings.');
    } catch (error) {
      if (error.name === 'TimeoutError') break;
      if (!['ECONNREFUSED', 'ECONNRESET'].includes(error.cause?.code)) throw error;
    }
    await sleep(600);
  }
  throw new Error(name + ' did not start in time.');
}

async function main() {
  if (!await available(3000, 'localhost')) throw new Error('Port 3000 is busy. If MyDoc is open, visit ' + home);
  if (!preview) {
    if (!await available(4000, '127.0.0.1')) throw new Error('Port 4000 is busy. Close the other API first.');
    const queues = await hasRedis();
    if (!queues) console.log('Redis unavailable. Local mode keeps hold expiry, but scheduled messages are off.');
    for (const name of ['shared', 'api', 'worker']) buildIfNeeded(name);
    const local = {
      PORT: '4000', CORS_ORIGINS: 'http://localhost:3000',
      DISABLE_REDIS: String(!queues), DISABLE_QUEUES: String(!queues),
    };
    start('API', 'apps/api', ['dist/main.js'], local);
    await waitFor(api + '/health', 'API health check (database and configured services)', 180000);
    console.log('Database connection ready.');
    if (!check) start('worker', 'apps/worker', ['dist/main.js'], local);
  } else {
    console.log('Sample preview only. To use Supabase, configure DATABASE_URL in .env and select live mode.');
  }
  start('website', 'apps/web', [require.resolve('next/dist/bin/next'), 'dev', '-H', 'localhost', '-p', '3000'], {
    NEXT_PUBLIC_DIRECTORY_MODE: preview ? 'preview' : 'live',
    NEXT_PUBLIC_API_URL: api, API_INTERNAL_URL: api, NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    NEXT_TELEMETRY_DISABLED: '1',
    ...(env.TURNSTILE_PROVIDER === 'mock' ? { NEXT_PUBLIC_TURNSTILE_SITE_KEY: '' } : {}),
  });
  const html = await waitFor(home, 'Website', 300000);
  if (check) {
    const booking = html.match(/href="(\/en\/book\/[^"]+)"/);
    if (booking) {
      await waitFor(new URL(booking[1].replaceAll('&amp;', '&'), home), 'Booking page', 120000);
      console.log('Booking page ready.');
    }
  }
  console.log('MyDoc is ready at ' + home);
  if (check) return stop(0);
  console.log('Keep this window open. Press Ctrl+C to stop MyDoc.');
  spawnSync('cmd.exe', ['/d', '/c', 'start', home], { windowsHide: true });
}

main().catch(error => { console.error(error.message); stop(1); });
