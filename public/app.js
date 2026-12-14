const $ = (id) => document.getElementById(id);
const format = (value) => new Intl.NumberFormat('pt-BR').format(value);
const labels = {
  starting: 'Preparando processos',
  running: 'Processando',
  completed: 'Concluído',
  failed: 'Falha',
  cancelled: 'Cancelado',
};
let current = null;
let stream = null;
let submitting = false;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) {
    node.textContent = text;
  }
  if (className) {
    node.className = className;
  }
  return node;
}

function isActive() {
  return current && ['starting', 'running'].includes(current.status);
}

function buttons() {
  $('start').disabled = $('demo').disabled = Boolean(submitting || isActive());
  $('cancel').hidden = !isActive();
}

function render(state) {
  current = state;
  $('status').textContent = labels[state.status];
  $('status').dataset.state = state.status;
  $('filename').textContent = state.filename;
  $('total-count').textContent = format(Object.values(state.counts).reduce((a, b) => a + b, 0));
  $('processed').textContent = format(state.processed);
  $('line-total').textContent = state.total === null ? 'Em leitura' : format(state.total);
  $('job-error').textContent = state.error
    ? `${state.error} Inicie o ActiveMQ com “docker compose up -d” e tente novamente.`
    : '';
  const percent =
    state.total === null ? 0 : state.total === 0 ? 100 : (100 * state.processed) / state.total;
  $('progress-bar').style.width = `${percent}%`;
  $('progress-text').textContent =
    state.total === null
      ? 'Leitura e contagem simultâneas. O total será conhecido ao final da leitura.'
      : `${format(state.processed)} de ${format(state.total)} linhas · ${percent.toFixed(0)}%`;
  const max = Math.max(1, ...Object.values(state.counts));
  $('words').replaceChildren(
    ...state.keywords.map((word) => {
      const row = element('div', undefined, 'word-row');
      const track = element('div', undefined, 'bar-track');
      const bar = element('div', undefined, 'bar');
      bar.style.width = `${(100 * state.counts[word]) / max}%`;
      track.append(bar);
      row.append(element('span', word), track, element('strong', format(state.counts[word])));
      return row;
    }),
  );
  $('readers').replaceChildren(
    ...state.readers.map((reader) => {
      const row = element('div', undefined, 'reader-row');
      row.append(
        element('span', `${reader.label}${reader.done ? ' · concluído' : ''}`),
        element('strong', `${format(reader.sent)} linhas`),
      );
      return row;
    }),
  );
  $('workers-list').replaceChildren(
    ...state.workers.map((worker) => {
      const row = element('div', undefined, 'worker-row');
      row.append(
        element('span', `Contador ${worker.id}${worker.ready ? '' : ' · iniciando'}`),
        element('strong', `${format(worker.lines)} linhas`),
      );
      return row;
    }),
  );
  $('download').disabled = false;
  buttons();
  updateTime();
  if (!isActive()) {
    stream?.close();
    stream = null;
  }
}

function follow(state) {
  stream?.close();
  render(state);
  if (!isActive()) {
    return;
  }
  stream = new EventSource(`/api/jobs/${state.id}/events`);
  stream.onmessage = (event) => render(JSON.parse(event.data));
  stream.onerror = () => {
    $('connection').textContent = 'Reconectando ao painel';
  };
  stream.onopen = () => {
    $('connection').textContent = 'Servidor conectado';
  };
}

function updateTime() {
  if (!current) {
    return;
  }
  const seconds = Math.max(0, ((current.finishedAt || Date.now()) - current.startedAt) / 1000);
  $('elapsed').textContent = `${seconds.toFixed(1).replace('.', ',')} s`;
}

setInterval(updateTime, 100);
$('workers').oninput = () => {
  $('workers-output').value = $('workers').value;
};
$('file').onchange = () => {
  $('file-label').textContent = $('file').files[0]?.name || 'Selecionar arquivo .txt';
};
async function start(demo = false) {
  $('form-error').textContent = '';
  const file = $('file').files[0];
  if (!demo && !file) {
    $('form-error').textContent = 'Selecione um arquivo de texto.';
    return;
  }
  if (file && !demo && file.size > 250 * 1024 * 1024) {
    $('form-error').textContent = 'O arquivo excede 250 MiB.';
    return;
  }
  submitting = true;
  buttons();
  try {
    const params = new URLSearchParams({
      keywords: $('keywords').value,
      workers: $('workers').value,
      filename: file?.name || '',
    });
    const response = await fetch(`/api/${demo ? 'demo' : 'jobs'}?${params}`, {
      method: 'POST',
      body: demo ? undefined : file,
    });
    const state = await response.json();
    if (!response.ok) {
      throw new Error(state.error);
    }
    follow(state);
    localStorage.setItem('mom-job', state.id);
  } catch (error) {
    $('form-error').textContent = error.message;
  } finally {
    submitting = false;
    buttons();
  }
}

$('job-form').onsubmit = (event) => {
  event.preventDefault();
  void start();
};
$('demo').onclick = () => void start(true);
$('cancel').onclick = async () => {
  try {
    const response = await fetch(`/api/jobs/${current.id}/cancel`, { method: 'POST' });
    if (!response.ok) {
      throw new Error('Não foi possível cancelar.');
    }
    render(await response.json());
  } catch (error) {
    $('form-error').textContent = error.message;
  }
};
$('download').onclick = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(current, null, 2)], { type: 'application/json' }),
  );
  const anchor = element('a');
  anchor.href = url;
  anchor.download = `mom-${current.id}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
try {
  const health = await fetch('/api/health');
  if (!health.ok) {
    throw new Error('Servidor indisponível.');
  }
  $('connection').textContent = 'Servidor conectado';
  const jobsResponse = await fetch('/api/jobs');
  const jobs = await jobsResponse.json();
  const saved = localStorage.getItem('mom-job');
  const job = jobs.find((item) => item.id === saved) || jobs.at(-1);
  if (job) {
    follow(job);
  }
} catch {
  $('connection').textContent = 'Servidor indisponível';
}
