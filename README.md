# MOM — Contagem paralela de palavras

Projeto individual de Programação Paralela e Distribuída (IFCE). Implementação em **JavaScript**, com Node.js, ActiveMQ Classic, dois leitores de arquivo, consumidores concorrentes e dashboard web.

## Executar

Requisitos: **Node.js 18.17 ou superior** e **Docker Desktop com Docker Compose**. Não há dependências npm; não é necessário executar `npm install`. Java não precisa estar instalado no computador: o broker executa no Docker.

```bash
git clone https://github.com/ayslana/mom.git
cd mom
docker compose up -d
npm start
```

Abra **http://localhost:3000** e clique em **Executar com arquivo de exemplo**. Na primeira execução o Docker precisa baixar a imagem. Aguarde o broker iniciar; acompanhe com `docker compose logs -f activemq`. Se o painel indicar falha de conexão, aguarde a inicialização e execute o exemplo novamente.

Para um arquivo próprio: selecione um `.txt` em UTF-8, informe palavras separadas por vírgula, escolha de 1 a 8 contadores e clique em **Iniciar contagem**. O dashboard mostra totais, linhas por leitor e por contador, tempo, estado e exportação JSON. É possível cancelar uma execução. Recarregar a página recupera o painel enquanto o servidor permanecer ligado.

Para encerrar: `Ctrl+C` no servidor e `docker compose down` no terminal. O broker padrão é local e os dados de execução são temporários.

## Como o projeto atende ao enunciado

| Etapa | Implementação |
| --- | --- |
| 1. Cliente solicita palavras | Formulário em `public/index.html` e `public/app.js` |
| 2. Duas execuções de leitores | Dois processos `src/reader.js`, iniciados pelo cliente por meio de `src/job.js` |
| 3. Produtores enviam linhas para a fila | Ambos publicam na mesma `/queue/MOM.LINHAS.<id>` |
| 4. Consumidores fazem a contagem | De 1 a 8 processos `src/worker.js`, três por padrão |
| 5. Publishers enviam contagens para o tópico | Cada contador publica em `/topic/MOM.PALAVRAS.<id>` |
| 6. Dashboard subscreve e acumula | Subscriber em `src/job.js`; interface atualizada por SSE |

O primeiro leitor envia as linhas **1, 3, 5…** e o segundo envia **2, 4, 6…**. Os dois percorrem o mesmo arquivo em streaming. A fila entrega cada linha a um consumidor; o tópico distribui os resultados aos inscritos. Nenhum texto de linha é enviado aos contadores por IPC: o transporte das linhas e das contagens é feito pelo ActiveMQ real.

Cada leitor e cada contador é um processo do sistema operacional, criado com `child_process.fork()`. Isso permite execução paralela em diferentes núcleos. IPC serve apenas para configuração, prontidão, progresso e conclusão dos leitores. O subscriber do dashboard reside no servidor, que repassa snapshots aos navegadores com Server-Sent Events.

## Resultado do exemplo

Arquivo: `examples/entrada.txt`, seis linhas.

| Palavra | Ocorrências |
| --- | ---: |
| javascript | 3 |
| mensagens | 4 |
| mom | 3 |
| consumidor | 3 |

Total: **13 ocorrências**, três linhas pares e três ímpares. A distribuição das seis linhas entre contadores pode variar; com um arquivo pequeno nem todos precisam receber trabalho.

Regras: palavras completas; caixa ignorada; pontuação separa palavras; Unicode normalizado com NFKC. `Java` não corresponde a `JavaScript`; `ação` corresponde a `AÇÃO`, mas difere de `acao`. Hífens e apóstrofos separam tokens. Palavras compostas e expressões com espaços não são aceitas como palavra-chave. Uma linha vazia conta como linha e produz zeros; uma quebra ao final não cria uma linha adicional.

## Testar

Testes automatizados sem broker:

```bash
npm test
```

Testes de integração com **ActiveMQ real e servidor já iniciados** (use outro terminal):

```bash
npm run test:integration
```

O segundo comando verifica contagens com 1, 3 e 8 contadores, leitores pares/ímpares, arquivo vazio, Unicode, CRLF, 2.000 linhas, impedimento de execução simultânea e cancelamento. Ele precisa de uma instância local sem outro trabalho em andamento.

Gerar um arquivo maior, com resultado conhecido:

```bash
npm run example:generate -- 100000
```

Isso cria `examples/grande.txt` (100.000 linhas). Para as quatro palavras do exemplo: `javascript=200000`, `mensagens=200000`, `mom=100000`, `consumidor=100000`. O gerador recusa sobrescrever um arquivo existente. Limite de upload: 250 MiB; limite por linha: 1 MiB.

## Configuração

Opcionalmente copie `.env.example` para `.env`. `HOST` e `PORT` configuram a interface; `BROKER_HOST`, `BROKER_PORT`, `BROKER_USER` e `BROKER_PASSWORD` configuram a conexão STOMP. Alterar a porta do broker no `.env` também exige ajustar o mapeamento do Compose. Para um ActiveMQ já instalado, habilite o conector `stomp://0.0.0.0:61613` e ajuste as credenciais conforme sua instalação.

O Compose fixa a imagem Apache `apache/activemq-classic:6.1.6`, disponível para Intel e ARM. A aplicação se conecta ao STOMP na porta **61613**, não ao OpenWire/JMS na 61616. O console administrativo do broker, quando disponível na configuração da imagem, usa http://localhost:8161/admin (credenciais padrão da imagem). O funcionamento do dashboard não depende desse console.

## Explicação e limites

A explicação arquivo por arquivo, a relação com os exemplos Java e um roteiro para apresentação estão em [docs/EXPLICACAO.md](docs/EXPLICACAO.md).

O projeto demonstra o workflow solicitado, com uma execução ativa por servidor. Arquivos são lidos em streaming, mas o subscriber mantém os números das linhas já processadas em um `Set` para impedir duplicidade (memória proporcional à quantidade de linhas). Receipts e prefetch de uma mensagem controlam o envio/consumo; isso prioriza clareza e previsibilidade, sem prometer ganho de desempenho em todo arquivo.

O tópico tem inscrição não durável; os totais e o histórico das últimas dez execuções ficam em memória. Mensagens não são persistentes. Uma falha de processo ou do broker encerra a execução com erro, sem retomada automática. Após reiniciar o servidor, deve-se reenviar o arquivo. Filas com identificadores próprios podem permanecer no broker até serem removidas ou até a recriação do container. Não é uma solução de recuperação após falhas para produção.

## Referências

- [Enunciado fornecido e exemplos Java](docs/EXPLICACAO.md#relação-com-os-exemplos-java) — material de referência do projeto.
- [Documentação oficial de STOMP no ActiveMQ](https://activemq.apache.org/components/classic/documentation/stomp).
- [Especificação STOMP 1.2](https://stomp.github.io/stomp-specification-1.2.html).
- [Imagem Apache no Docker Hub](https://hub.docker.com/r/apache/activemq-classic/tags).
