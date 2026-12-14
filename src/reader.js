// Cada leitor seleciona uma paridade de linhas e as envia para a fila do ActiveMQ.
import { Stomp } from './stomp.js';
import { selectedLines } from './lines.js';

let broker;
// Avisa o coordenador sobre o andamento pelo canal local entre os processos.
const notify = (message) =>
  new Promise((resolve, reject) =>
    process.send(message, (error) => (error ? reject(error) : resolve())),
  );
// Informa a falha ao coordenador antes de encerrar este leitor.
async function fail(error) {
  try {
    await notify({ type: 'error', message: error.message });
  } finally {
    process.exit(1);
  }
}

// Recebe a configuração do coordenador, publica as linhas e avisa quando termina o envio.
process.once('message', async ({ file, parity, queue, jobId }) => {
  try {
    broker = await Stomp.connect();
    broker.on('failure', (error) => void fail(error));
    let sent = 0;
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
