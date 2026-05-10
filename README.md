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
