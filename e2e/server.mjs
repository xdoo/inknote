import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const port = Number(process.argv[2]);
const socket = createServer().listen(port, '127.0.0.1');
await once(socket, 'listening');
await new Promise((resolve) => socket.close(resolve));

const cwd = await mkdtemp(join(tmpdir(), 'inknote-e2e-'));
const wrangler = resolve('node_modules/wrangler/bin/wrangler.js');
let child;
let stopping = false;

function stop() {
  stopping = true;
  child?.kill('SIGTERM');
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

async function run(...args) {
  if (stopping) return;
  child = spawn(process.execPath, [wrangler, ...args], {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  const [code, signal] = await once(child, 'close');
  child = undefined;
  if (!stopping && (code !== 0 || signal)) {
    throw new Error(`Wrangler beendet: ${signal || code}`);
  }
}

try {
  for (const path of ['public', 'functions', 'wrangler.toml', 'schema.sql']) {
    await cp(path, join(cwd, path), { recursive: true });
  }
  await run('d1', 'execute', 'inknote', '--local', '--file', 'schema.sql');
  await run('pages', 'dev', 'public', '--ip', '127.0.0.1', '--port', String(port),
    '--inspector-port', '0', '--show-interactive-dev-session', 'false');
} finally {
  await rm(cwd, { recursive: true, force: true });
}
