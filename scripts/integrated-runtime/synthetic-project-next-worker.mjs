import http from 'node:http';
import next from 'next';

const root = process.argv[2];
const port = Number(process.env.PORT);
const hostname = '127.0.0.1';
const distDir = process.env.EA_FACTORY_SYNTHETIC_NEXT_DIST_DIR;
if (!root || !Number.isInteger(port) || port < 1024 || !distDir) throw new Error('Synthetic Next worker requires repository, local port, and isolated build directory.');
process.chdir(root);
// Next 16's custom-server wrapper loads next.config.ts itself; the repository
// config accepts only this nonce-scoped development distDir so this disposable
// workflow does not share the ordinary `.next/dev` cache.
const app = next({ dev: true, dir: root, hostname, port, customServer: true });
await app.prepare();
const handle = app.getRequestHandler();
const server = http.createServer((req, res) => handle(req, res));
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, hostname, resolve); });
console.log(JSON.stringify({ event: 'factory-synthetic-next-ready', host: hostname, port, pid: process.pid }));
let closing = false;
async function stop() {
  if (closing) return;
  closing = true;
  await new Promise(resolve => server.close(resolve));
  await app.close();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
