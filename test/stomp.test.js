// Confere a montagem das mensagens STOMP e o tratamento dos dados e recibos recebidos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode, Parser, Stomp } from '../src/stomp.js';

test('parser recompõe frame byte a byte com UTF-8, NUL e escapes', () => {
  const bytes = encode('MESSAGE', { subscription: 'a:b\\c\nd', ack: '123' }, 'ação\0fim');
  const parser = new Parser();
  const frames = [];
  for (const byte of bytes) {
    frames.push(...parser.push(Buffer.from([byte])));
  }
  assert.equal(frames.length, 1);
  assert.equal(frames[0].body, 'ação\0fim');
  assert.equal(frames[0].headers.subscription, 'a:b\\c\nd');
});
test('parser aceita heartbeats, múltiplos frames, CRLF e frames sem content-length', () => {
  const parser = new Parser();
  const frames = parser.push(
    Buffer.from('\n\r\nCONNECTED\r\nversion:1.2\r\n\r\n\0\nMESSAGE\nsubscription:1\n\nolá\0'),
  );
  assert.equal(frames.length, 2);
  assert.equal(frames[0].headers.version, '1.2');
  assert.equal(frames[1].body, 'olá');
});
test('cabeçalhos repetidos preservam primeiro valor e tamanhos inválidos são rejeitados', () => {
  assert.equal(
    new Parser().push(Buffer.from('RECEIPT\nreceipt-id:1\nreceipt-id:2\n\n\0'))[0].headers[
      'receipt-id'
    ],
    '1',
  );
  for (const text of [
    'MESSAGE\ncontent-length:-1\n\nx\0',
    'MESSAGE\ncontent-length:99999999\n\nx\0',
    'MESSAGE\ncontent-length:1\n\nxx',
    'MESSAGE\nx:bad\\t\n\n\0',
  ]) {
    assert.throws(() => new Parser().push(Buffer.from(text)));
  }
});
test('RECEIPT resolve apenas operação correspondente e ERROR rejeita pendências', async () => {
  const broker = new Stomp();
  broker.socket = { destroy() {} };
  const first = broker.wait('one');
  const second = broker.wait('two');
  broker.receive({ command: 'RECEIPT', headers: { 'receipt-id': 'one' } });
  await first;
  assert.equal(broker.pending.size, 1);
  broker.receive({ command: 'ERROR', headers: { message: 'acesso negado' } });
  await assert.rejects(second, /acesso negado/);
  assert.equal(broker.pending.size, 0);
});
