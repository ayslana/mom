// Recebe o arquivo pela API, cria a execução e envia o andamento para o navegador.
import './config.js';
import http from 'node:http';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm, copyFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { keywordsFrom } from './count.js';
import { Job } from './job.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const data = path.join(root, '.data');
await mkdir(data, { recursive: true });
const jobs = new Map();
const listeners = new Set();
let accepting = false;
let active = null;
// Responde às chamadas da API com o status HTTP e os dados em JSON.
const json = (response, status, payload) => {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(JSON.stringify(payload));
};
// Formata o estado para envio por SSE, o canal de atualizações mantido com o navegador.
const snapshot = (state) => `data: ${JSON.stringify(state)}\n\n`;
// Envia o estado atual a cada 250 ms para os painéis conectados que conseguem receber.
const broadcast = setInterval(() => {
  for (const listener of listeners) {
    if (!listener.response.writableNeedDrain) {
      listener.response.write(snapshot(listener.job.state));
    }
  }
}, 250);

// Trata os pedidos de criação, consulta e cancelamento e entrega os arquivos da interface.
const server = http.createServer(async (request, response) => {
  let upload;
  try {
    const url = new URL(request.url, 'http://localhost');
    if (request.method === 'GET' && url.pathname === '/api/health') {
      return json(response, 200, {
        ok: true,
        broker: `${process.env.BROKER_HOST || '127.0.0.1'}:${process.env.BROKER_PORT || 61613}`,
      });
    }
    if (request.method === 'GET' && url.pathname === '/api/jobs') {
      return json(
        response,
        200,
        [...jobs.values()].map((job) => job.state),
      );
    }
    const jobRoute = /^\/api\/jobs\/([a-f0-9-]+)(\/events|\/cancel)?$/.exec(url.pathname);
    if (jobRoute) {
      const job = jobs.get(jobRoute[1]);
      if (!job) {
        return json(response, 404, { error: 'Execução não encontrada.' });
      }
      if (request.method === 'GET' && jobRoute[2] === '/events') {
        response.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        });
        response.write(snapshot(job.state));
        const listener = { response, job };
        listeners.add(listener);
        response.on('close', () => listeners.delete(listener));
        return;
      }
      if (request.method === 'POST' && jobRoute[2] === '/cancel') {
        job.finish('cancelled');
        return json(response, 200, job.state);
      }
      if (request.method === 'GET' && !jobRoute[2]) {
        return json(response, 200, job.state);
      }
    }
    if (request.method === 'POST' && ['/api/jobs', '/api/demo'].includes(url.pathname)) {
      if (accepting || active?.active) {
        return json(response, 409, {
          error: 'Já existe uma execução. Aguarde ou cancele antes de iniciar outra.',
        });
      }
      const keywords = keywordsFrom(url.searchParams.get('keywords'));
      const workers = Number(url.searchParams.get('workers') || 3);
      if (!Number.isInteger(workers) || workers < 1 || workers > 8) {
        return json(response, 400, { error: 'Use de 1 a 8 contadores.' });
      }
      accepting = true;
      try {
        upload = path.join(data, `${randomUUID()}.txt`);
        const demo = url.pathname === '/api/demo';
        if (demo) {
          await copyFile(path.join(root, 'examples/entrada.txt'), upload);
        } else {
          let size = 0;
          const limit = new Transform({
            // Repassa o upload para gravação enquanto verifica o limite de tamanho.
            transform(chunk, encoding, callback) {
              size += chunk.length;
              callback(
                size > 250 * 1024 * 1024 ? new Error('O arquivo excede 250 MiB.') : null,
                chunk,
              );
            },
          });
          await pipeline(request, limit, createWriteStream(upload, { flags: 'wx' }));
        }
        const filename = demo
          ? 'entrada.txt (exemplo)'
          : path.basename(url.searchParams.get('filename') || 'entrada.txt');
        const job = new Job({ file: upload, filename, keywords, workers });
        jobs.set(job.state.id, job);
        active = job;
        while (jobs.size > 10) {
          const id = jobs.keys().next().value;
          for (const listener of listeners) {
            if (listener.job.state.id === id) {
              listener.response.end();
              listeners.delete(listener);
            }
          }
          jobs.delete(id);
        }
        json(response, 202, job.state);
        void job.start();
      } finally {
        accepting = false;
      }
      return;
    }
    const files = {
      '/': ['index.html', 'text/html'],
      '/app.js': ['app.js', 'text/javascript'],
      '/style.css': ['style.css', 'text/css'],
    };
    if (request.method === 'GET' && files[url.pathname]) {
      const [filename, type] = files[url.pathname];
      response.writeHead(200, {
        'content-type': `${type}; charset=utf-8`,
        'x-content-type-options': 'nosniff',
      });
      createReadStream(path.join(root, 'public', filename)).pipe(response);
      return;
    }
    json(response, 404, { error: 'Rota não encontrada.' });
  } catch (error) {
    if (upload) {
      void rm(upload, { force: true });
    }
    if (!response.headersSent && !response.destroyed) {
      json(response, 400, { error: error.message });
    }
  }
});
server.requestTimeout = 10 * 60 * 1000;
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () =>
  console.log(`MOM: http://${process.env.HOST || '127.0.0.1'}:${server.address().port}`),
);
// Cancela a execução ativa e fecha as conexões quando o servidor é encerrado.
function shutdown() {
  active?.finish('cancelled');
  clearInterval(broadcast);
  for (const { response } of listeners) {
    response.end();
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
