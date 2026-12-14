// Faz a leitura do arquivo usada pelos dois produtores de linhas.
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

// Percorre o arquivo e entrega apenas as linhas pares ou ímpares ao leitor correspondente.
export async function* selectedLines(file, parity) {
  const input = createReadStream(file, { encoding: 'utf8' });
  const lines = createInterface({ input, crlfDelay: Infinity });
  input.on('error', (error) => lines.emit('error', error));
  let lineNumber = 0;
  try {
    for await (const text of lines) {
      lineNumber++;
      if (Buffer.byteLength(text) > 1024 * 1024) {
        throw new Error('Uma linha excede o limite de 1 MiB.');
      }
      if (lineNumber % 2 === parity) {
        yield { lineNumber, text };
      }
    }
  } finally {
    lines.close();
    input.destroy();
  }
}
