// Consome linhas da fila, conta as palavras e publica os resultados no tópico do ActiveMQ.
import { Stomp } from './stomp.js';
import { countWords } from './count.js';

// Recebe os parâmetros do coordenador e prepara este contador para trabalhar.
process.once('message', async ({ queue, topic, keywords, jobId, workerId }) => {
  try {
    const broker = await Stomp.connect();
    broker.on('failure', (error) => {
      process.send?.({ type: 'error', message: error.message });
      process.exit(1);
    });
    await broker.subscribe(
      queue,
      // Processa uma linha e confirma seu consumo depois que o resultado foi publicado.
      async (frame) => {
        const line = JSON.parse(frame.body);
        if (line.jobId !== jobId) {
          throw new Error('Mensagem de outra execução.');
        }
        const counts = countWords(line.text, keywords);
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
