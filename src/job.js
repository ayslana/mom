import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { Stomp } from './stomp.js';

export class Job {
  children = new Set();
  seen = new Set();
  constructor({ file, filename, keywords, workers, onChange = () => {} }) {
    this.file = file;
    this.onChange = onChange;
    this.state = {
      id: randomUUID(),
      filename,
      keywords,
      status: 'starting',
      error: null,
      counts: Object.fromEntries(keywords.map((word) => [word, 0])),
      processed: 0,
      total: null,
      readers: [
        { label: 'Ímpares', sent: 0, done: false },
        { label: 'Pares', sent: 0, done: false },
      ],
      workers: Array.from({ length: workers }, (_, i) => ({ id: i + 1, lines: 0, ready: false })),
      startedAt: Date.now(),
      finishedAt: null,
    };
    this.queue = `/queue/MOM.LINHAS.${this.state.id}`;
    this.topic = `/topic/MOM.PALAVRAS.${this.state.id}`;
  }
  get active() {
    return ['starting', 'running'].includes(this.state.status);
  }
  changed() {
    this.onChange(this.state);
  }
  touch() {
    this.lastActivity = Date.now();
  }

  async start() {
    this.touch();
    this.watchdog = setInterval(() => {
      if (Date.now() - this.lastActivity > 60000) {
        this.finish('failed', 'Nenhuma atividade por 60 segundos. Verifique o broker.');
      }
    }, 5000);
    try {
      this.broker = await Stomp.connect();
      if (!this.active) {
        return this.broker.close();
      }
      this.broker.on('failure', (error) => {
        if (this.active) {
          this.finish('failed', error.message);
        }
      });
      // A inscrição do dashboard precisa existir ANTES da publicação dos resultados.
      await this.broker.subscribe(this.topic, (frame) => this.result(JSON.parse(frame.body)));
      await Promise.all(this.state.workers.map((worker) => this.launchWorker(worker)));
      if (!this.active) {
        return;
      }
      this.state.status = 'running';
      this.changed();
      this.launchReader(1, 0);
      this.launchReader(0, 1);
    } catch (error) {
      this.finish('failed', `ActiveMQ: ${error.message}`);
    }
  }

  spawn(script, params, handler) {
    const child = fork(new URL(script, import.meta.url), [], {
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    this.children.add(child);
    child.on('error', (error) => this.finish('failed', error.message));
    child.on('message', (message) => {
      if (!this.active) {
        return;
      }
      this.touch();
      if (message.type === 'error') {
        this.finish('failed', message.message);
      } else {
        handler(message);
      }
    });
    child.on('exit', (code) => {
      this.children.delete(child);
      if (this.active && (script === './worker.js' || code !== 0)) {
        this.finish('failed', `Processo ${script} encerrado (código ${code}).`);
      }
    });
    child.send({ ...params, jobId: this.state.id, queue: this.queue, topic: this.topic });
    return child;
  }

  launchWorker(worker) {
    return new Promise((resolve, reject) => {
      const child = this.spawn(
        './worker.js',
        { keywords: this.state.keywords, workerId: worker.id },
        (message) => {
          if (message.type === 'ready') {
            worker.ready = true;
            this.changed();
            resolve();
          }
        },
      );
      child.once('exit', () => {
        if (!worker.ready) {
          reject(new Error('Contador não iniciou.'));
        }
      });
      child.once('error', reject);
    });
  }

  launchReader(parity, index) {
    const child = this.spawn('./reader.js', { file: this.file, parity }, (message) => {
      const reader = this.state.readers[index];
      if (['progress', 'done'].includes(message.type)) {
        reader.sent = message.sent;
      }
      if (message.type === 'done') {
        reader.done = true;
        if (this.state.readers.every((item) => item.done)) {
          this.state.total = this.state.readers.reduce((sum, item) => sum + item.sent, 0);
          this.checkComplete();
        }
      }
      this.changed();
    });
    child.once('exit', () => {
      if (this.active && !this.state.readers[index].done) {
        this.finish('failed', 'Um leitor terminou sem informar a conclusão.');
      }
    });
  }

  result(message) {
    if (!this.active || message.jobId !== this.state.id) {
      return;
    }
    this.touch();
    // Redelivery pode repetir publicação. Cada linha contribui apenas uma vez.
    if (this.seen.has(message.lineNumber)) {
      return;
    }
    this.seen.add(message.lineNumber);
    for (const word of this.state.keywords) {
      this.state.counts[word] += message.counts[word] || 0;
    }
    this.state.processed++;
    this.state.workers[message.workerId - 1].lines++;
    this.checkComplete();
    this.changed();
  }

  checkComplete() {
    if (this.state.total !== null && this.state.processed === this.state.total) {
      this.finish('completed');
    }
  }

  finish(status, error = null) {
    if (!this.active) {
      return;
    }
    this.state.status = status;
    this.state.error = error;
    this.state.finishedAt = Date.now();
    clearInterval(this.watchdog);
    for (const child of this.children) {
      child.kill();
    }
    this.broker?.close();
    this.seen.clear();
    void rm(this.file, { force: true }).catch(() => {});
    this.changed();
  }
}
