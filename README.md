# AI-Webservices

Dedicated NestJS service for the AI and agent features extracted from `webservices`.

## What Lives Here

- `POST /ai/ask` for AI Q&A
- `POST /ai/ask/stream` for streaming AI responses
- `POST /ai/add-expense` for AI-assisted finance entry
- `GET /ai` for available NVIDIA-backed model options
- `POST /agent/message` for the agent runtime
- `GET /agent/conversations` for saved agent conversations
- `POST /agent/reset` for session reset

This service is designed to use the **same MongoDB** as the main `webservices` repo by keeping the same `MONGODB_URI` environment variable.

## New Standalone Agent

There is now a separate `remote-agent` module that does not depend on the existing AI/agent implementation.

- `POST /remote-agent/chat` sends a prompt to Hugging Face or NVIDIA through LangChain's OpenAI-compatible client
- `POST /remote-agent/chat/stream` streams the response text back as it is generated
- `GET /remote-agent/providers` shows which providers are configured
- `GET /remote-agent/ui` opens a simple browser chat page
- `POST /gold-prediction/forecast` returns a 1-2 day XAU/USD forecast
- `GET /gold-prediction/ui` opens the gold prediction browser page

Supported provider env vars:

- Hugging Face: `HF_TOKEN` or `HF_API_KEY`
- NVIDIA: `NVIDIA_API_KEY`

Switch providers by setting `FREE_AGENT_PROVIDER` to `auto`, `huggingface`, or `nvidia`.

Default models:

- Hugging Face: `deepseek-ai/DeepSeek-V3-0324`
- NVIDIA: `meta/llama-3.3-70b-instruct`

Recommended setup:

1. Create a free Hugging Face token with Inference Providers permissions.
2. Put the token in `.env` as `HF_TOKEN`.
3. Start the service and call `POST /remote-agent/chat`.
4. Open `http://localhost:3001/remote-agent/ui` in your browser for the built-in demo page.
5. Open `http://localhost:3001/gold-prediction/ui` to run the prediction agent.

The prediction agent uses XAUS public no-key data:

- `https://xaus.com/api/v1/history`
- `https://xaus.com/api/v1/spot`
- `https://xaus.com/api/v1/intraday?symbol=xau`
- `https://xaus.com/api/v1/intraday?symbol=xag`

Example request:

```bash
curl -X POST http://localhost:3001/remote-agent/chat \
  -H "Content-Type: application/json" \
  -d "{\"message\":\"Explain transformers in one paragraph.\"}"
```

## Setup

```bash
npm install
```

Create a local `.env` from `.env.example` and point `MONGODB_URI` to the same database used by `webservices`.

## Run

```bash
npm run start:dev
```

## Build

```bash
npm run build
```
