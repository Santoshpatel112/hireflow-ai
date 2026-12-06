import { spawn } from 'child_process';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const MONGOD_BIN = '/opt/homebrew/bin/mongod';
const MONGO_PORT = 27099;
const SERVER_PORT = 5099;
const CLIENT_PORT = 4173;
const DB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hireflow-e2e-mongo-'));

const children = [];

function startProcess(cmd, args, opts = {}) {
  const child = spawn(cmd, args, {
    stdio: ['ignore', 'ignore', 'pipe'],
    ...opts,
  });
  children.push(child);
  return child;
}

async function waitForPort(port, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await new Promise((resolve) => {
      const sock = net.connect(port, '127.0.0.1');
      sock.once('connect', () => {
        sock.destroy();
        resolve(true);
      });
      sock.once('error', () => {
        sock.destroy();
        resolve(false);
      });
    });
    if (ok) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for TCP port ${port}`);
}

async function waitForUrl(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function cleanup() {
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  await new Promise((r) => setTimeout(r, 1000));
  fs.rmSync(DB_DIR, { recursive: true, force: true });
}

async function main() {
  try {
    console.log('1. Starting isolated E2E mongod...');
    const mongod = startProcess(MONGOD_BIN, [
      '--dbpath',
      DB_DIR,
      '--port',
      String(MONGO_PORT),
      '--bind_ip',
      '127.0.0.1',
      '--quiet',
    ]);
    mongod.stderr.on('data', (d) => process.stderr.write(`[mongod] ${d}`));

    await waitForPort(MONGO_PORT);

    console.log('2. Starting Express backend server...');
    const server = startProcess('node', ['dist/server.js'], {
      cwd: path.join(ROOT, 'server'),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        NODE_ENV: 'development',
        PORT: String(SERVER_PORT),
        MONGODB_URI: `mongodb://127.0.0.1:${MONGO_PORT}/hireflow_e2e_test`,
        JWT_SECRET: 'e2e-test-jwt-secret-key-at-least-32-chars',
        CORS_ORIGIN: `http://localhost:${CLIENT_PORT}`,
      },
    });
    server.stdout.on('data', (d) => process.stdout.write(`[server] ${d}`));
    server.stderr.on('data', (d) => process.stderr.write(`[server-err] ${d}`));

    await waitForUrl(`http://127.0.0.1:${SERVER_PORT}/api/v1/health`);

    console.log('3. Starting Vite frontend dev server...');
    const client = startProcess(
      'npx',
      ['vite', '--port', String(CLIENT_PORT), '--strictPort'],
      {
        cwd: path.join(ROOT, 'client'),
        env: {
          ...process.env,
          VITE_PORT: String(CLIENT_PORT),
          VITE_PROXY_TARGET: `http://127.0.0.1:${SERVER_PORT}`,
        },
      },
    );
    client.stderr.on('data', (d) => process.stderr.write(`[client-err] ${d}`));

    await waitForUrl(`http://localhost:${CLIENT_PORT}`);

    console.log('4. Executing Playwright E2E test suite...');
    const exitCode = await new Promise((resolve) => {
      const pw = spawn('npx', ['playwright', 'test'], {
        cwd: path.join(ROOT, 'client'),
        stdio: 'inherit',
        env: {
          ...process.env,
          E2E_BASE_URL: `http://localhost:${CLIENT_PORT}`,
        },
      });
      pw.on('close', (code) => resolve(code ?? 1));
    });

    await cleanup();
    process.exit(exitCode);
  } catch (err) {
    console.error('E2E runner failed:', err);
    await cleanup();
    process.exit(1);
  }
}

main();
