import { Body, Controller, Get, Header, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { RemoteAgentService } from './remote-agent.service';
import { RemoteAgentChatDto } from './dto/remote-agent-chat.dto';

@Controller('remote-agent')
export class RemoteAgentController {
  constructor(private readonly remoteAgentService: RemoteAgentService) {}

  @Get('providers')
  providers() {
    return this.remoteAgentService.listProviders();
  }

  @Post('chat')
  chat(@Body() body: RemoteAgentChatDto) {
    return this.remoteAgentService.chat(body);
  }

  @Post('chat/stream')
  async chatStream(
    @Body() body: RemoteAgentChatDto,
    @Res() res: Response,
  ) {
    res.status(200);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');

    for await (const chunk of this.remoteAgentService.chatStream(body)) {
      res.write(chunk);
    }

    res.end();
  }

  @Get('ui')
  @Header('Content-Type', 'text/html; charset=utf-8')
  ui() {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Remote Agent</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #08111f;
      --panel: rgba(10, 18, 35, 0.82);
      --panel-2: rgba(18, 28, 50, 0.95);
      --line: rgba(148, 163, 184, 0.2);
      --text: #e2e8f0;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --accent-2: #22c55e;
      --danger: #fb7185;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background:
        radial-gradient(circle at top left, rgba(56, 189, 248, 0.18), transparent 30%),
        radial-gradient(circle at bottom right, rgba(34, 197, 94, 0.12), transparent 28%),
        linear-gradient(135deg, #050816 0%, #0b1220 45%, #0f172a 100%);
      color: var(--text);
    }
    .shell {
      max-width: 1100px;
      margin: 0 auto;
      padding: 32px 20px 40px;
    }
    .hero {
      display: grid;
      gap: 16px;
      padding: 28px;
      border: 1px solid var(--line);
      border-radius: 24px;
      background: linear-gradient(180deg, rgba(15, 23, 42, 0.92), rgba(2, 6, 23, 0.88));
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.35);
    }
    h1 {
      margin: 0;
      font-size: clamp(2rem, 4vw, 3.6rem);
      letter-spacing: -0.04em;
    }
    .sub {
      color: var(--muted);
      max-width: 70ch;
      line-height: 1.6;
    }
    .grid {
      display: grid;
      grid-template-columns: 1.1fr 0.9fr;
      gap: 18px;
      margin-top: 20px;
    }
    .card {
      border: 1px solid var(--line);
      border-radius: 20px;
      background: var(--panel);
      backdrop-filter: blur(16px);
      padding: 18px;
    }
    label {
      display: block;
      font-size: 0.88rem;
      color: var(--muted);
      margin-bottom: 8px;
    }
    input, select, textarea, button {
      width: 100%;
      border-radius: 14px;
      border: 1px solid rgba(148, 163, 184, 0.22);
      background: var(--panel-2);
      color: var(--text);
      padding: 12px 14px;
      font: inherit;
    }
    textarea {
      min-height: 140px;
      resize: vertical;
    }
    .row { display: grid; gap: 12px; margin-bottom: 14px; }
    .two { grid-template-columns: 1fr 1fr; }
    button {
      cursor: pointer;
      font-weight: 700;
      background: linear-gradient(135deg, #38bdf8, #22c55e);
      color: #04111f;
      border: none;
      transition: transform 120ms ease, filter 120ms ease;
    }
    button:hover { transform: translateY(-1px); filter: brightness(1.05); }
    .ghost {
      background: transparent;
      color: var(--text);
      border: 1px solid rgba(148, 163, 184, 0.3);
    }
    .toolbar {
      display: grid;
      grid-template-columns: 1fr auto auto;
      gap: 10px;
      align-items: end;
    }
    pre {
      min-height: 280px;
      margin: 0;
      white-space: pre-wrap;
      word-break: break-word;
      line-height: 1.6;
      color: #dbeafe;
    }
    .meta {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 14px;
      color: var(--muted);
      font-size: 0.92rem;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      padding: 6px 10px;
      border-radius: 999px;
      border: 1px solid rgba(148, 163, 184, 0.2);
      background: rgba(15, 23, 42, 0.75);
    }
    .status { color: var(--accent-2); }
    .error { color: var(--danger); }
    @media (max-width: 900px) {
      .grid, .two, .toolbar { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="shell">
    <section class="hero">
      <div class="meta">
        <span class="pill">Remote Agent UI</span>
        <span class="pill">POST /remote-agent/chat</span>
        <span class="pill">POST /remote-agent/chat/stream</span>
      </div>
      <h1>Chat with Hugging Face or NVIDIA from this Nest app</h1>
      <p class="sub">This page talks to the new standalone module. It uses whichever provider is configured in your environment, with Hugging Face as the preferred free-tier option when available.</p>
    </section>

    <div class="grid">
      <section class="card">
        <div class="row two">
          <div>
            <label for="provider">Provider</label>
            <select id="provider">
              <option value="auto">Auto</option>
              <option value="huggingface">Hugging Face</option>
              <option value="nvidia">NVIDIA</option>
            </select>
          </div>
          <div>
            <label for="model">Model override</label>
            <input id="model" placeholder="Leave blank to use env default" />
          </div>
        </div>
        <div class="row two">
          <div>
            <label for="temperature">Temperature</label>
            <input id="temperature" type="number" min="0" max="2" step="0.1" value="0.2" />
          </div>
          <div>
            <label for="maxTokens">Max tokens</label>
            <input id="maxTokens" type="number" min="1" max="4096" step="1" value="512" />
          </div>
        </div>
        <div class="row">
          <label for="systemPrompt">System prompt</label>
          <textarea id="systemPrompt">You are a helpful, concise AI assistant.</textarea>
        </div>
        <div class="row">
          <label for="message">Message</label>
          <textarea id="message">Explain transformers in one paragraph.</textarea>
        </div>
        <div class="toolbar">
          <button id="send">Send</button>
          <button id="stream" class="ghost">Stream</button>
          <button id="clear" class="ghost">Clear</button>
        </div>
      </section>

      <section class="card">
        <div class="meta">
          <span class="pill status" id="providerStatus">Ready</span>
          <span class="pill" id="routeStatus">Idle</span>
        </div>
        <pre id="output">Your response will appear here.</pre>
      </section>
    </div>
  </div>
  <script>
    const state = {
      running: false,
    };

    const output = document.getElementById('output');
    const providerStatus = document.getElementById('providerStatus');
    const routeStatus = document.getElementById('routeStatus');
    const sendBtn = document.getElementById('send');
    const streamBtn = document.getElementById('stream');
    const clearBtn = document.getElementById('clear');

    function readPayload() {
      return {
        provider: document.getElementById('provider').value,
        model: document.getElementById('model').value || undefined,
        temperature: Number(document.getElementById('temperature').value),
        maxTokens: Number(document.getElementById('maxTokens').value),
        systemPrompt: document.getElementById('systemPrompt').value,
        message: document.getElementById('message').value,
      };
    }

    function setRunning(value, label) {
      state.running = value;
      sendBtn.disabled = value;
      streamBtn.disabled = value;
      providerStatus.textContent = label || (value ? 'Working' : 'Ready');
    }

    async function sendRequest(path, streaming) {
      const payload = readPayload();
      output.textContent = '';
      routeStatus.textContent = path;
      routeStatus.className = 'pill';
      setRunning(true, streaming ? 'Streaming' : 'Sending');

      try {
        const response = await fetch(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || ('Request failed with ' + response.status));
        }

        if (!streaming) {
          const data = await response.json();
          output.textContent = data.content ?? JSON.stringify(data, null, 2);
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          output.textContent += decoder.decode(value, { stream: true });
        }
      } catch (error) {
        routeStatus.textContent = 'Error';
        routeStatus.className = 'pill error';
        output.textContent = error instanceof Error ? error.message : String(error);
      } finally {
        setRunning(false);
      }
    }

    sendBtn.addEventListener('click', () => sendRequest('/remote-agent/chat', false));
    streamBtn.addEventListener('click', () => sendRequest('/remote-agent/chat/stream', true));
    clearBtn.addEventListener('click', () => {
      output.textContent = 'Your response will appear here.';
      routeStatus.textContent = 'Idle';
      routeStatus.className = 'pill';
    });

    fetch('/remote-agent/providers')
      .then((res) => res.json())
      .then((providers) => {
        const ready = providers.filter((provider) => provider.configured).map((provider) => provider.provider);
        providerStatus.textContent = ready.length ? 'Configured: ' + ready.join(', ') : 'No provider configured';
      })
      .catch(() => {
        providerStatus.textContent = 'Provider status unavailable';
      });
  </script>
</body>
</html>`;
  }
}
