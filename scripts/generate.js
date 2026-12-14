import { createWriteStream } from 'node:fs';
import { once } from 'node:events';
const amount = Number(process.argv[2] || 100000);
const file = process.argv[3] || 'examples/grande.txt';
if (!Number.isInteger(amount) || amount < 1 || amount > 10000000) {
  throw new Error('Use entre 1 e 10.000.000 linhas.');
}
const output = createWriteStream(file, { flags: 'wx' });
output.on('error', (error) => {
  console.error(error.message);
  process.exit(1);
});
for (let i = 0; i < amount; i++) {
  if (!output.write('JavaScript MOM mensagens consumidor. JavaScript mensagens.\n')) {
    await once(output, 'drain');
  }
}
output.end();
await once(output, 'finish');
console.log(
  `${file}: ${amount} linhas; javascript=${2 * amount}; mensagens=${2 * amount}; mom=${amount}; consumidor=${amount}`,
);
