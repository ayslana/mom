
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

## Configuração

Copie `.env.example` para `.env` se precisar alterar as portas ou a conexão com o broker. Limites: 250 MiB por arquivo e 1 MiB por linha.
