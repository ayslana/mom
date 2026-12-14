// Confere a divisão entre pares e ímpares e o tratamento de arquivos vazios ou inválidos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { selectedLines } from '../src/lines.js';
import { countWords } from '../src/count.js';

// Cria um arquivo temporário com o conteúdo do teste e agenda sua remoção.
async function fixture(t, text) {
  const folder = await mkdtemp(path.join(tmpdir(), 'mom-test-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'input.txt');
  await writeFile(file, text);
  return file;
}

// Reúne as linhas de uma paridade em uma lista para comparar com o resultado esperado.
async function read(file, parity) {
  const result = [];
  for await (const line of selectedLines(file, parity)) {
    result.push(line);
  }
  return result;
}

test('pares e ímpares preservam vazias, CRLF e última linha sem quebra', async (t) => {
  const file = await fixture(t, 'um\r\n\r\ntrês\r\nquatro\r\ncinco');
  const [odd, even] = await Promise.all([read(file, 1), read(file, 0)]);
  assert.deepEqual(
    odd.map((item) => item.lineNumber),
    [1, 3, 5],
  );
  assert.deepEqual(even, [
    { lineNumber: 2, text: '' },
    { lineNumber: 4, text: 'quatro' },
  ]);
  assert.equal(new Set([...odd, ...even].map((item) => item.lineNumber)).size, 5);
});
test('arquivo vazio e quebra final não criam linha fictícia', async (t) => {
  const empty = await fixture(t, '');
  assert.deepEqual(await read(empty, 1), []);
  const one = await fixture(t, 'a\n');
  assert.equal((await read(one, 1)).length, 1);
  assert.equal((await read(one, 0)).length, 0);
});
test('arquivo de exemplo resulta na contagem documentada', async () => {
  const file = new URL('../examples/entrada.txt', import.meta.url);
  const keys = ['javascript', 'mensagens', 'mom', 'consumidor'];
  const totals = Object.fromEntries(keys.map((key) => [key, 0]));
  let lines = 0;
  for (const parity of [0, 1]) {
    for await (const line of selectedLines(file, parity)) {
      lines++;
      const counts = countWords(line.text, keys);
      for (const key of keys) {
        totals[key] += counts[key];
      }
    }
  }
  assert.equal(lines, 6);
  assert.deepEqual(totals, { javascript: 3, mensagens: 4, mom: 3, consumidor: 3 });
});
test('linhas acima de 1 MiB são rejeitadas', async (t) => {
  const file = await fixture(t, 'x'.repeat(1024 * 1024 + 1));
  await assert.rejects(read(file, 1), /1 MiB/);
});
test('falha de leitura é propagada', async () => {
  await assert.rejects(read('/arquivo-mom-inexistente.txt', 1), /ENOENT/);
});
