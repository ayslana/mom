import { Stomp } from './stomp.js';
import { countWords } from './count.js';

process.once('message', async ({ queue, topic, keywords, jobId, workerId }) => {
  try {
    const broker = await Stomp.connect();
    broker.on('failure', (error) => {
      process.send?.({ type: 'error', message: error.message });
      process.exit(1);
    });
    await broker.subscribe(
      queue,
      async (frame) => {
        const line = JSON.parse(frame.body);
        if (line.jobId !== jobId) {
          throw new Error('Mensagem de outra execução.');
        }
        const counts = countWords(line.text, keywords);
        // Primeiro confirma a publicação do resultado; só depois confirma o consumo da linha.
        await broker.send(topic, { jobId, lineNumber: line.lineNumber, workerId, counts });
        await broker.ack(frame);
      },
      true,
    );
    process.send?.({ type: 'ready' });
  } catch (error) {
    process.send?.({ type: 'error', message: error.message });
    process.exit(1);
  }
});
