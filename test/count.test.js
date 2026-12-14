// Confere a validação das palavras e a contagem, incluindo acentos e entradas vazias.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countWords, keywordsFrom } from '../src/count.js';

test('palavras inteiras, pontuação, caixa e acentuação', () => {
  const keywords = keywordsFrom('Java, javascript, ação, mom, JAVA');
  assert.deepEqual(keywords, ['java', 'javascript', 'ação', 'mom']);
  assert.deepEqual(
    countWords('JAVA, JavaScript! Java. AÇÃO ac\u0327a\u0303o acao; MOM/mom, momento.', keywords),
    { java: 2, javascript: 1, ação: 2, mom: 2 },
  );
});
test('entradas inválidas não iniciam contagem', () => {
  for (const input of ['', ', ,', null, 'duas palavras', 'a.b', 'a-b', 'x'.repeat(81)]) {
    assert.throws(() => keywordsFrom(input));
  }
  assert.throws(() => keywordsFrom(Array.from({ length: 51 }, (_, i) => `palavra${i}`).join(',')));
});
test('palavras com nomes de propriedades de objetos são contadas normalmente', () => {
  assert.deepEqual(
    countWords(
      '__proto__ constructor tostring constructor',
      keywordsFrom('__proto__,constructor,toString'),
    ),
    { ['__proto__']: 1, constructor: 2, tostring: 1 },
  );
});
test('linha vazia gera contagem zero para todas as palavras', () => {
  assert.deepEqual(countWords('', ['a', 'b']), { a: 0, b: 0 });
});
