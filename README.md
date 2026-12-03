# Aplicação de LLM para Montagem de Treinos

Aplicação web que sugere treinos usando exercícios da base local, organizada por grupo muscular. Aceita nível iniciante, intermediário ou avançado e, se não informar, usa exercícios para iniciantes.

## Requisitos

- Node.js 20.6 ou superior
- Chave da OpenRouter

## Como rodar

Na pasta do projeto, copie `.env.example` para `.env`:

```text
cp .env.example .env
```

Edite `.env` e informe sua chave em `OPENROUTER_API_KEY`. Depois:

```text
npm start
```

Abra http://localhost:3000

## Testes

```text
npm run teste:offline
```

Os testes completos usam a API e consomem cota:

```text
npm run teste
```

## Estrutura

- `server.js`: servidor e API
- `src/`: integração com a LLM, classificação, base de exercícios e respostas
- `dados/`: exercícios separados por grupo muscular
- `public/index.html`: interface web