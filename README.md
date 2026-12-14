# MOM

Contagem paralela de palavras em JavaScript, com Node.js, ActiveMQ Classic e interface web.

## Requisitos

- Node.js 18.17 ou superior.
- Docker Desktop com Docker Compose.

Não há dependências npm externas.

## Executar

```bash
git clone https://github.com/ayslana/mom.git
cd mom
docker compose up -d
npm start
```

Abra http://localhost:3000 e execute o arquivo de exemplo ou selecione um arquivo `.txt` em UTF-8. Informe as palavras separadas por vírgula.

Para encerrar, use `Ctrl+C` no servidor e `docker compose down`.

## Testes

```bash
npm test
```

Com o servidor e o ActiveMQ em execução:

```bash
npm run test:integration
```

## Formatação e lint

A configuração do Prettier em `.prettierrc.cjs` padroniza JavaScript, HTML, CSS, JSON, Markdown e YAML. São usados dois espaços de indentação, aspas simples no JavaScript e ponto e vírgula. O `.editorconfig` mantém a indentação e as quebras de linha consistentes nos editores compatíveis.

O lint usa ESLint 8, que precisa estar disponível no ambiente. As regras em `.eslintrc.cjs` distinguem o código Node.js do código do navegador e verificam variáveis, comparações e blocos de controle:

```bash
npm run lint
npm run lint:fix
```

O arquivo `.prettierignore` exclui uploads, configurações locais e dados de exemplo da formatação.

## Configuração

Copie `.env.example` para `.env` se precisar alterar as portas ou a conexão com o broker. Limites: 250 MiB por arquivo e 1 MiB por linha.

O `compose.yaml` inicia o ActiveMQ. O `package.json` reúne os dados do projeto, a versão mínima do Node.js e os comandos de execução e testes; por ser JSON, sua finalidade fica descrita aqui.
