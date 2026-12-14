import { Stomp } from './stomp.js';
import { selectedLines } from './lines.js';

let broker;
const notify = (message) =>
  new Promise((resolve, reject) =>
    process.send(message, (error) => (error ? reject(error) : resolve())),
  );
async function fail(error) {
  try {
    await notify({ type: 'error', message: error.message });
  } finally {
    process.exit(1);
  }
}

process.once('message', async ({ file, parity, queue, jobId }) => {
  try {
    broker = await Stomp.connect();
    broker.on('failure', (error) => void fail(error));
    let sent = 0;
    // Numeração humana: 1 é ímpar, 2 é par. Cada processo percorre o arquivo em streaming.
    for await (const line of selectedLines(file, parity)) {
      await broker.send(queue, { jobId, ...line });
      sent++;
      if (sent % 100 === 0) {
        process.send?.({ type: 'progress', parity, sent });
      }
    }
    await notify({ type: 'done', parity, sent });
    broker.removeAllListeners('failure');
    broker.close();
    process.disconnect();
  } catch (error) {
    await fail(error);
  }
});
