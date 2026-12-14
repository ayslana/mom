// Testa o fluxo completo com o servidor e o ActiveMQ reais, que precisam estar em execução.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
const base = process.env.TEST_URL || 'http://127.0.0.1:3000';
// Chama a API e retorna os dados da resposta, interrompendo o teste se houver erro.
async function request(route, options) {
  const response = await fetch(`${base}${route}`, {
    ...options,
    signal: AbortSignal.timeout(15000),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || `HTTP ${response.status}`);
  }
  return payload;
}

// Envia um arquivo e consulta o andamento até concluir, falhar ou atingir o prazo do teste.
async function run(body, keywords, workers, filename = 'teste.txt') {
  const params = new URLSearchParams({ keywords, workers, filename });
  const job = await request(`/api/jobs?${params}`, { method: 'POST', body });
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const state = await request(`/api/jobs/${job.id}`);
    if (state.status === 'failed') {
      throw new Error(state.error);
    }
    if (state.status === 'completed') {
      return state;
    }
    await delay(100);
  }
  await request(`/api/jobs/${job.id}/cancel`, { method: 'POST' });
  throw new Error('A execução não terminou em 60 segundos.');
}

const example = await readFile(new URL('../examples/entrada.txt', import.meta.url));
for (const workers of [1, 3, 8]) {
  const state = await run(example, 'javascript,mensagens,mom,consumidor', workers);
  assert.deepEqual(state.counts, { javascript: 3, mensagens: 4, mom: 3, consumidor: 3 });
  assert.equal(state.processed, 6);
  assert.equal(state.total, 6);
  assert.deepEqual(
    state.readers.map((reader) => reader.sent),
    [3, 3],
  );
  assert.equal(
    state.workers.reduce((sum, worker) => sum + worker.lines, 0),
    6,
  );
  console.log(`OK: exemplo com ${workers} contador(es).`);
}
const empty = await run('', 'mom', 3);
assert.equal(empty.total, 0);
assert.deepEqual(empty.counts, { mom: 0 });
const special = await run(
  'AÇÃO ação acao\r\n\r\nJavaScript JAVA JavaScript',
  'ação,java,javascript',
  3,
);
assert.deepEqual(special.counts, { ação: 2, java: 1, javascript: 2 });
assert.equal(special.total, 3);
const big = await run(
  'JavaScript MOM mensagens consumidor. JavaScript mensagens.\n'.repeat(2000),
  'javascript,mensagens,mom,consumidor',
  3,
);
assert.deepEqual(big.counts, { javascript: 4000, mensagens: 4000, mom: 2000, consumidor: 2000 });
assert.equal(big.processed, 2000);
const params = new URLSearchParams({ keywords: 'mom', workers: 3 });
const cancellable = await request(`/api/jobs?${params}`, {
  method: 'POST',
  body: 'mom\n'.repeat(20000),
});
const concurrent = await fetch(`${base}/api/demo?${params}`, { method: 'POST' });
assert.equal(concurrent.status, 409);
await concurrent.json();
const cancelled = await request(`/api/jobs/${cancellable.id}/cancel`, { method: 'POST' });
assert.equal(cancelled.status, 'cancelled');
console.log(
  'OK: arquivo vazio, CRLF, acentuação, última linha sem quebra, 2.000 linhas, concorrência e cancelamento.',
);
