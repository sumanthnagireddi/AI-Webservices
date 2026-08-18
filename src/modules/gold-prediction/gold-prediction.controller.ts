import { Body, Controller, Get, Header, Param, Post, Query } from '@nestjs/common';
import { GoldPredictionService } from './gold-prediction.service';
import { GoldForecastDto } from './dto/gold-forecast.dto';

@Controller('gold-prediction')
export class GoldPredictionController {
  constructor(private readonly goldPredictionService: GoldPredictionService) {}

  @Get('health')
  health() {
    return {
      status: 'ok',
      module: 'gold-prediction',
      source: 'xaus.com/api/v1',
    };
  }

  @Post('forecast')
  forecast(@Body() body: GoldForecastDto) {
    return this.goldPredictionService.forecast(body);
  }

  @Get('runs')
  runs(@Query('limit') limit?: string) {
    return this.goldPredictionService.listRuns(Number(limit ?? 20));
  }

  @Get('runs/latest')
  latest() {
    return this.goldPredictionService.getLatestRun();
  }

  @Get('runs/:id')
  runById(@Param('id') id: string) {
    return this.goldPredictionService.getRunById(id);
  }

  @Get('ui')
  @Header('Content-Type', 'text/html; charset=utf-8')
  ui() {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Gold Forecast Agent</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #07111f;
      --panel: rgba(10, 18, 35, 0.86);
      --line: rgba(148, 163, 184, 0.18);
      --text: #e2e8f0;
      --muted: #94a3b8;
      --accent: #f59e0b;
      --accent-2: #38bdf8;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      color: var(--text);
      background:
        radial-gradient(circle at top right, rgba(245, 158, 11, 0.18), transparent 24%),
        radial-gradient(circle at left center, rgba(56, 189, 248, 0.14), transparent 22%),
        linear-gradient(135deg, #030712 0%, #0b1220 45%, #111827 100%);
    }
    .wrap { max-width: 1180px; margin: 0 auto; padding: 32px 20px 42px; }
    .hero {
      padding: 28px;
      border-radius: 24px;
      border: 1px solid var(--line);
      background: linear-gradient(180deg, rgba(15, 23, 42, 0.96), rgba(2, 6, 23, 0.9));
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.35);
    }
    h1 {
      margin: 0;
      font-size: clamp(2rem, 4vw, 3.4rem);
      letter-spacing: -0.04em;
    }
    .sub { color: var(--muted); line-height: 1.6; max-width: 72ch; }
    .grid {
      display: grid;
      grid-template-columns: 0.95fr 1.05fr;
      gap: 18px;
      margin-top: 20px;
    }
    .card {
      padding: 18px;
      border-radius: 20px;
      border: 1px solid var(--line);
      background: var(--panel);
      backdrop-filter: blur(16px);
    }
    label { display: block; margin-bottom: 8px; color: var(--muted); font-size: 0.88rem; }
    input, select, textarea, button {
      width: 100%;
      border-radius: 14px;
      border: 1px solid rgba(148, 163, 184, 0.22);
      background: rgba(15, 23, 42, 0.92);
      color: var(--text);
      padding: 12px 14px;
      font: inherit;
    }
    textarea { min-height: 128px; resize: vertical; }
    .row { display: grid; gap: 12px; margin-bottom: 14px; }
    .two { grid-template-columns: 1fr 1fr; }
    .three { grid-template-columns: repeat(3, 1fr); }
    button {
      cursor: pointer;
      font-weight: 800;
      border: none;
      color: #1f1300;
      background: linear-gradient(135deg, #f59e0b, #fbbf24);
      transition: transform 120ms ease, filter 120ms ease;
    }
    button:hover { transform: translateY(-1px); filter: brightness(1.04); }
    pre {
      margin: 0;
      white-space: pre-wrap;
      word-break: break-word;
      line-height: 1.55;
      color: #e0f2fe;
      min-height: 380px;
    }
    .pills { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
    .pill {
      display: inline-flex;
      padding: 6px 10px;
      border-radius: 999px;
      border: 1px solid rgba(148, 163, 184, 0.2);
      background: rgba(15, 23, 42, 0.72);
      color: var(--muted);
      font-size: 0.92rem;
    }
    @media (max-width: 900px) {
      .grid, .two, .three { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <section class="hero">
      <div class="pills">
        <span class="pill">XAUS history</span>
        <span class="pill">XAU/XAG intraday</span>
        <span class="pill">1-2 day forecast</span>
      </div>
      <h1>Gold prediction agent</h1>
      <p class="sub">This agent estimates the next 1 or 2 days of XAU/USD using XAUS daily history, intraday momentum, and context signals like silver, BTC, and central-bank reserve metrics. It is a heuristic forecast, not a guarantee.</p>
    </section>

    <div class="grid">
      <section class="card">
        <div class="row three">
          <div>
            <label for="horizonDays">Forecast horizon</label>
            <select id="horizonDays">
              <option value="1">1 day</option>
              <option value="2" selected>2 days</option>
            </select>
          </div>
          <div>
            <label for="historyWindow">History window</label>
            <input id="historyWindow" type="number" min="20" max="365" value="120" />
          </div>
          <div>
            <label for="currency">Currency</label>
            <select id="currency">
              <option>USD</option>
              <option>EUR</option>
              <option>GBP</option>
              <option>INR</option>
            </select>
          </div>
        </div>
        <div class="row">
          <label for="includeDependencies">Dependencies</label>
          <select id="includeDependencies">
            <option value="true" selected>Use silver, BTC, and reserves context</option>
            <option value="false">Use gold history only</option>
          </select>
        </div>
        <button id="run">Run forecast</button>
      </section>

      <section class="card">
        <pre id="output">Your forecast will appear here.</pre>
      </section>
    </div>
  </div>

  <script>
    const output = document.getElementById('output');
    const runBtn = document.getElementById('run');

    function buildPayload() {
      return {
        horizonDays: Number(document.getElementById('horizonDays').value),
        historyWindow: Number(document.getElementById('historyWindow').value),
        currency: document.getElementById('currency').value,
        includeDependencies: document.getElementById('includeDependencies').value === 'true',
      };
    }

    function formatResult(data) {
      return [
        'Narrative:',
        data.narrative,
        '',
        'Forecast:',
        JSON.stringify(data.forecast, null, 2),
        '',
        'Basis:',
        JSON.stringify(data.basis, null, 2),
        '',
        'Context:',
        JSON.stringify(data.context, null, 2),
        '',
        'Warnings:',
        ...(data.warnings || []).map((warning) => '- ' + warning),
      ].join('\n');
    }

    runBtn.addEventListener('click', async () => {
      output.textContent = 'Running forecast...';
      try {
        const response = await fetch('/gold-prediction/forecast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildPayload()),
        });

        if (!response.ok) {
          throw new Error(await response.text());
        }

        const data = await response.json();
        output.textContent = formatResult(data);
      } catch (error) {
        output.textContent = error instanceof Error ? error.message : String(error);
      }
    });
  </script>
</body>
</html>`;
  }
}
