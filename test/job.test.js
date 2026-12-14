// Confere a soma dos resultados, a conclusão e o cancelamento sem iniciar processos reais.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Job } from '../src/job.js';

// Prepara uma execução pequena para testar o coordenador isoladamente.
function job() {
  return new Job({
    file: '/tmp/mom-test-absent.txt',
    filename: 'test.txt',
    keywords: ['mom'],
    workers: 2,
  });
}

// Simula o resultado enviado por um contador para uma linha.
function result(item, lineNumber, workerId = 1) {
  item.result({ jobId: item.state.id, lineNumber, workerId, counts: { mom: 2 } });
}

test('resultados fora de ordem e repetidos não duplicam a contagem', () => {
  const item = job();
  item.state.total = 3;
  result(item, 2);
  result(item, 2, 2);
  result(item, 1, 2);
  assert.equal(item.state.counts.mom, 4);
  assert.equal(item.state.status, 'starting');
  result(item, 3);
  assert.equal(item.state.counts.mom, 6);
  assert.equal(item.state.processed, 3);
  assert.equal(item.state.status, 'completed');
  assert.equal(
    item.state.workers.reduce((sum, worker) => sum + worker.lines, 0),
    3,
  );
});
test('não termina antes de conhecer total de ambos os leitores', () => {
  const item = job();
  result(item, 1);
  assert.equal(item.state.status, 'starting');
  item.state.total = 1;
  item.checkComplete();
  assert.equal(item.state.status, 'completed');
});
test('arquivo vazio termina e mensagens de outra execução são ignoradas', () => {
  const item = job();
  item.result({ jobId: 'outra' });
  assert.equal(item.state.processed, 0);
  item.state.total = 0;
  item.checkComplete();
  assert.equal(item.state.status, 'completed');
});
test('cancelamento é definitivo e encerra processos', () => {
  const item = job();
  let killed = 0;
  item.children.add({
    kill() {
      killed++;
    },
  });
  item.finish('cancelled');
  result(item, 1);
  item.finish('completed');
  assert.equal(killed, 1);
  assert.equal(item.state.status, 'cancelled');
  assert.equal(item.state.processed, 0);
});
