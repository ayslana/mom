// Faz a comunicação com o ActiveMQ pelo protocolo STOMP sobre uma conexão TCP.
import net from 'node:net';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';

// Prepara caracteres especiais para envio nos cabeçalhos das mensagens.
const escape = (value) =>
  String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/:/g, '\\c');
// Recupera os caracteres originais dos cabeçalhos recebidos.
const unescape = (value) =>
  value.replace(/\\(.)/g, (_, char) => {
    const chars = { r: '\r', n: '\n', c: ':', '\\': '\\' };
    if (!Object.hasOwn(chars, char)) {
      throw new Error('Escape STOMP inválido.');
    }
    return chars[char];
  });

// Monta um frame STOMP com comando, cabeçalhos e corpo para enviá-lo pela conexão.
export function encode(command, headers = {}, body = '') {
  const bytes = Buffer.from(body);
  const entries = { ...headers };
  if (['SEND', 'MESSAGE', 'ERROR'].includes(command)) {
    entries['content-length'] = bytes.length;
  }
  const convert = ['CONNECT', 'CONNECTED'].includes(command) ? String : escape;
  return Buffer.concat([
    Buffer.from(
      `${command}\n${Object.entries(entries)
        .map(([k, v]) => `${convert(k)}:${convert(v)}\n`)
        .join('')}\n`,
    ),
    bytes,
    Buffer.from([0]),
  ]);
}

// Reconstrói as mensagens STOMP a partir dos pedaços de dados que chegam pela rede.
export class Parser {
  buffer = Buffer.alloc(0);
  // Acrescenta os bytes recebidos e devolve as mensagens que já estão completas.
  push(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const frames = [];
    while (this.buffer.length) {
      while ([10, 13].includes(this.buffer[0])) {
        this.buffer = this.buffer.subarray(1);
      }
      if (!this.buffer.length) {
        break;
      }
      if (this.buffer.length > 4 * 1024 * 1024) {
        throw new Error('Frame STOMP muito grande.');
      }
      const separator = /\r?\n\r?\n/.exec(
        this.buffer.toString('utf8', 0, Math.min(this.buffer.length, 65536)),
      );
      if (!separator) {
        break;
      }
      const headerBytes = Buffer.byteLength(separator.input.slice(0, separator.index));
      const start = headerBytes + Buffer.byteLength(separator[0]);
      const [command, ...lines] = this.buffer.subarray(0, headerBytes).toString().split(/\r?\n/);
      const headers = Object.create(null);
      for (const line of lines) {
        const colon = line.indexOf(':');
        if (colon < 1) {
          throw new Error('Cabeçalho STOMP inválido.');
        }
        const convert = ['CONNECT', 'CONNECTED'].includes(command) ? String : unescape;
        const key = convert(line.slice(0, colon));
        if (!Object.hasOwn(headers, key)) {
          headers[key] = convert(line.slice(colon + 1));
        }
      }
      let end;
      if (headers['content-length'] !== undefined) {
        if (!/^\d+$/.test(headers['content-length'])) {
          throw new Error('Tamanho STOMP inválido.');
        }
        end = start + Number(headers['content-length']);
        if (end > 4 * 1024 * 1024) {
          throw new Error('Frame STOMP muito grande.');
        }
        if (this.buffer.length <= end) {
          break;
        }
        if (this.buffer[end] !== 0) {
          throw new Error('Terminador STOMP inválido.');
        }
      } else {
        end = this.buffer.indexOf(0, start);
        if (end < 0) {
          break;
        }
      }
      frames.push({ command, headers, body: this.buffer.subarray(start, end).toString('utf8') });
      this.buffer = this.buffer.subarray(end + 1);
    }
    return frames;
  }
}

// Mantém a conexão, as inscrições em filas e tópicos e as confirmações pendentes.
export class Stomp extends EventEmitter {
  pending = new Map();
  subscriptions = new Map();
  closed = false;
  parser = new Parser();

  // Abre a conexão TCP e aguarda o ActiveMQ aceitar a conexão STOMP.
  static async connect() {
    const client = new Stomp();
    const host = process.env.BROKER_HOST || '127.0.0.1';
    client.socket = net.createConnection({ host, port: Number(process.env.BROKER_PORT || 61613) });
    client.socket.setNoDelay(true);
    client.socket.on('error', (error) => client.fail(error));
    client.socket.on('close', () => {
      if (!client.closed) {
        client.fail(new Error('Conexão com o broker encerrada.'));
      }
    });
    client.socket.on('data', (chunk) => {
      try {
        for (const frame of client.parser.push(chunk)) {
          client.receive(frame);
        }
      } catch (error) {
        client.fail(error);
      }
    });
    const connected = client.wait('connected');
    client.socket.once('connect', () =>
      client.socket.write(
        encode('CONNECT', {
          'accept-version': '1.2',
          host,
          login: process.env.BROKER_USER || 'admin',
          passcode: process.env.BROKER_PASSWORD || 'admin',
          'heart-beat': '0,0',
        }),
      ),
    );
    await connected;
    return client;
  }

  // Aguarda uma resposta identificada e falha a conexão se o prazo de dez segundos acabar.
  wait(id) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => this.fail(new Error('Sem resposta do ActiveMQ em 10 segundos.')),
        10000,
      );
      this.pending.set(id, { resolve, reject, timer });
    });
  }

  // Encaminha cada resposta para a operação pendente ou para o assinante da mensagem.
  receive(frame) {
    if (frame.command === 'ERROR') {
      return this.fail(new Error(frame.headers.message || frame.body || 'Erro do ActiveMQ.'));
    }
    const key = frame.command === 'CONNECTED' ? 'connected' : frame.headers['receipt-id'];
    if (this.pending.has(key)) {
      const pending = this.pending.get(key);
      clearTimeout(pending.timer);
      this.pending.delete(key);
      pending.resolve(frame);
    }
    if (frame.command === 'MESSAGE') {
      const handler = this.subscriptions.get(frame.headers.subscription);
      if (handler) {
        Promise.resolve()
          .then(() => handler(frame))
          .catch((error) => this.fail(error));
      }
    }
  }

  // Envia um comando e aguarda o recibo de processamento pelo ActiveMQ.
  async command(command, headers = {}, body = '') {
    if (this.closed) {
      throw new Error('Conexão STOMP fechada.');
    }
    const receipt = randomUUID();
    const done = this.wait(receipt);
    this.socket.write(encode(command, { ...headers, receipt }, body));
    await done;
  }

  // Inscreve um consumidor em uma fila ou tópico e define como confirmar as entregas.
  async subscribe(destination, handler, manual = false) {
    const id = randomUUID();
    this.subscriptions.set(id, handler);
    await this.command('SUBSCRIBE', {
      id,
      destination,
      ack: manual ? 'client-individual' : 'auto',
      'activemq.prefetchSize': '1',
    });
    return id;
  }

  // Publica um objeto em JSON na fila ou no tópico indicado.
  send(destination, message) {
    return this.command(
      'SEND',
      { destination, 'content-type': 'application/json;charset=utf-8', persistent: 'false' },
      JSON.stringify(message),
    );
  }

  // Confirma ao ActiveMQ o consumo da mensagem recebida.
  ack(frame) {
    return this.command('ACK', { id: frame.headers.ack });
  }

  // Interrompe a conexão, rejeita as esperas pendentes e avisa os interessados sobre a falha.
  fail(error) {
    if (this.closed) {
      return;
    }
    this.closed = true;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
    this.socket?.destroy();
    this.emit('failure', error);
  }

  // Encerra a conexão usando a mesma rotina de limpeza das falhas.
  close() {
    if (this.closed) {
      return;
    }
    this.fail(new Error('Conexão encerrada pela aplicação.'));
  }
}
