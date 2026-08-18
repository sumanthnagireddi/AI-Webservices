import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import axios from 'axios';
import { ChatOpenAI } from '@langchain/openai';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { GoldForecastCurrency, GoldForecastDto } from './dto/gold-forecast.dto';
import {
  GoldForecastRun,
  GoldForecastRunDocument,
  GoldForecastTrigger,
} from './schema/gold-forecast-run.schema';

type HistoryPoint = {
  d: string;
  c: number;
  h?: number;
  l?: number;
};

type SpotResponse = {
  spot_usd_oz: number;
  xau?: {
    price: number;
    currency: string;
    unit: string;
  };
  silver_usd_oz?: number;
  gold_silver_ratio?: number;
  btc_usd?: number;
  btc_gold_oz?: number;
  gold_market_cap_usd?: number;
  gold_supply_tonnes?: number;
  annual_production_tonnes?: number;
  underground_reserves_tonnes?: number;
  cb_reserves_tonnes?: number;
  cb_net_purchases_tonnes?: number;
  updated_at?: string;
  data_state?: {
    status?: string;
    as_of?: string;
    age_seconds?: number;
  };
};

type CaratResponse = {
  currency: string;
  timestamp: string;
  price_gram_24k: string;
  price_gram_22k: string;
  price_gram_18k: string;
};

type HistoryResponse = {
  symbol: string;
  interval: string;
  points: HistoryPoint[];
  high_52w?: number;
  low_52w?: number;
  return_ytd_pct?: number;
  return_1y_pct?: number;
  updated_at?: string;
};

type IntradayResponse = {
  symbol: string;
  points: Array<{ t: string; p: number }>;
  coverage_seconds?: number;
  data_state?: {
    status?: string;
    as_of?: string;
    age_seconds?: number;
  };
  updated_at?: string;
};

type ForecastPoint = {
  date: string;
  forecastPerGram24k: number;
  lowPerGram24k: number;
  highPerGram24k: number;
  changePct: number;
  direction: 'bullish' | 'bearish' | 'flat';
  perGram: {
    k24: number;
    k22: number;
    k18: number;
  };
};

type ForecastResponse = {
  currentDay: {
    date: string;
    currency: string;
    retailPremiumFactor: number;
    perGram: {
      k24: number;
      k22: number;
      k18: number;
    };
  };
  ai?: {
    enabled: boolean;
    provider?: string;
    model?: string;
    confidence?: number;
    baselinePerGram24k?: number[];
    adjustedPerGram24k?: number[];
    notes?: string;
  };
  source: {
    history: string;
    spot: string;
    carat: string;
    intradayXau: string;
    intradayXag: string;
  };
  basis: {
    lastCloseUsdOz: number;
    historyWindow: number;
    trendScore: number;
    momentumScore: number;
    volatilityScore: number;
    dependencyScore: number;
  };
  context: {
    spotUsdOz: number;
    silverUsdOz?: number;
    goldSilverRatio?: number;
    btcUsd?: number;
    btcGoldOz?: number;
    goldMarketCapUsd?: number;
    centralBankReservesTonnes?: number;
    netCentralBankPurchasesTonnes?: number;
  };
  forecast: ForecastPoint[];
  narrative: string;
  warnings: string[];
  generatedAt: string;
};

type AiRefinementResult = {
  provider: string;
  model: string;
  confidence: number;
  adjustedPerGram24k: number[];
  notes: string;
};

@Injectable()
export class GoldPredictionService {
  private readonly logger = new Logger(GoldPredictionService.name);
  private readonly baseUrl = 'https://xaus.com/api/v1';
  private readonly caratBaseUrl = 'https://api.goldprice.dev/v1';

  constructor(
    @InjectModel(GoldForecastRun.name)
    private readonly runModel: Model<GoldForecastRunDocument>,
  ) {}

  async forecast(request: GoldForecastDto): Promise<ForecastResponse> {
    const response = await this.buildForecast(request);
    await this.persistRun('manual', request, response);
    return response;
  }

  private async buildForecast(request: GoldForecastDto): Promise<ForecastResponse> {
    const historyWindow = request.historyWindow ?? 120;
    const currency = request.currency ?? 'INR';
    const retailPremiumFactor = this.resolveRetailPremiumFactor(currency);
    const currentDayOverride = request.anchorPricePerGram24k;
    const [history, xausSpot, carat, xauIntraday, xagIntraday] = await Promise.all([
      this.fetchHistory(),
      this.fetchXausSpot(),
      this.fetchCarat(currency),
      this.fetchIntraday('xau'),
      this.fetchIntraday('xag'),
    ]);

    const closes = this.normalizeCloses(history.points).slice(-historyWindow);
    if (closes.length < 20) {
      throw new ServiceUnavailableException(
        'Not enough history to build a forecast. XAUS history returned fewer than 20 closes.',
      );
    }

    const lastClose = closes[closes.length - 1]?.close ?? xausSpot.spot_usd_oz;
    const logPrices = closes.map((point) => Math.log(point.close));
    const returns = this.computeReturns(closes);

    const trendScore = this.linearRegressionSlope(logPrices.slice(-Math.min(60, logPrices.length)));
    const momentumScore = this.computeMomentum(closes);
    const volatilityScore = this.computeVolatility(returns.slice(-Math.min(30, returns.length)));
    const dependencyScore = this.computeDependencyScore(xausSpot, xauIntraday, xagIntraday);

    const horizon = request.horizonDays ?? 2;
    const forecast: ForecastPoint[] = [];
    const baseCurrentPerGram24k =
      currentDayOverride ?? this.parseDecimal(carat.price_gram_24k) * retailPremiumFactor;
    let runningPrice = baseCurrentPerGram24k;
    const currentDayDate =
      this.extractDate(carat.timestamp) ??
      this.extractDate(xausSpot.updated_at) ??
      this.addDays(
        closes[closes.length - 1]?.date ?? new Date().toISOString(),
        0,
      );

    for (let day = 1; day <= horizon; day += 1) {
      const drift = this.composeDailyDrift(
        trendScore,
        momentumScore,
        volatilityScore,
        dependencyScore,
        day,
      );
      runningPrice = runningPrice * Math.exp(drift);
      const band = Math.max(0.006, volatilityScore * Math.sqrt(day) * 1.35);
      const direction = this.classifyDirection(drift);

      forecast.push({
        date: this.addDays(closes[closes.length - 1]?.date ?? new Date().toISOString(), day),
        forecastPerGram24k: this.round(runningPrice),
        lowPerGram24k: this.round(runningPrice * (1 - band)),
        highPerGram24k: this.round(runningPrice * (1 + band)),
        changePct: this.round(((runningPrice - baseCurrentPerGram24k) / baseCurrentPerGram24k) * 100, 2),
        direction,
        perGram: this.buildPerGramValues(runningPrice),
      });
    }

    const aiRefinement = request.useAi !== false
      ? await this.tryAiRefinement({
          currency,
          currentDayDate,
          retailPremiumFactor,
          currentPerGram24k: baseCurrentPerGram24k,
          trendScore,
          momentumScore,
          volatilityScore,
          dependencyScore,
          forecast,
          xausSpot,
          history,
          xauIntraday,
          xagIntraday,
        })
      : null;

    const finalForecast = aiRefinement
      ? this.blendForecastWithAi(forecast, aiRefinement, baseCurrentPerGram24k)
      : forecast;

    const narrative = this.buildNarrative(
      finalForecast,
      trendScore,
      momentumScore,
      volatilityScore,
      dependencyScore,
      xausSpot,
      currency,
      baseCurrentPerGram24k,
    );

    const response: ForecastResponse = {
      currentDay: {
        date: currentDayDate,
        currency,
        retailPremiumFactor: this.round(retailPremiumFactor, 3),
        perGram: {
          k24: this.round(baseCurrentPerGram24k),
          k22: this.round(baseCurrentPerGram24k * (22 / 24)),
          k18: this.round(baseCurrentPerGram24k * (18 / 24)),
        },
      },
      source: {
        history: 'https://xaus.com/api/v1/history',
        spot: 'https://xaus.com/api/v1/spot?compact=1&fresh=1',
        carat: `https://api.goldprice.dev/v1/carat?currency=${currency}`,
        intradayXau: 'https://xaus.com/api/v1/intraday?symbol=xau&hours=48&fresh=1',
        intradayXag: 'https://xaus.com/api/v1/intraday?symbol=xag&hours=48&fresh=1',
      },
      basis: {
        lastCloseUsdOz: this.round(lastClose),
        historyWindow: closes.length,
        trendScore: this.round(trendScore, 6),
        momentumScore: this.round(momentumScore, 6),
        volatilityScore: this.round(volatilityScore, 6),
        dependencyScore: this.round(dependencyScore, 6),
      },
      context: {
        spotUsdOz: this.round(xausSpot.spot_usd_oz),
        silverUsdOz: xausSpot.silver_usd_oz ? this.round(xausSpot.silver_usd_oz) : undefined,
        goldSilverRatio: xausSpot.gold_silver_ratio ? this.round(xausSpot.gold_silver_ratio) : undefined,
        btcUsd: xausSpot.btc_usd ? this.round(xausSpot.btc_usd) : undefined,
        btcGoldOz: xausSpot.btc_gold_oz ? this.round(xausSpot.btc_gold_oz) : undefined,
        goldMarketCapUsd: xausSpot.gold_market_cap_usd ? this.round(xausSpot.gold_market_cap_usd) : undefined,
        centralBankReservesTonnes: xausSpot.cb_reserves_tonnes ? this.round(xausSpot.cb_reserves_tonnes) : undefined,
        netCentralBankPurchasesTonnes: xausSpot.cb_net_purchases_tonnes
          ? this.round(xausSpot.cb_net_purchases_tonnes)
          : undefined,
      },
      forecast: finalForecast,
      narrative,
      ai: aiRefinement
        ? {
            enabled: true,
            provider: aiRefinement.provider,
            model: aiRefinement.model,
            confidence: this.round(aiRefinement.confidence, 2),
            baselinePerGram24k: forecast.map((point) => point.forecastPerGram24k),
            adjustedPerGram24k: finalForecast.map((point) => point.forecastPerGram24k),
            notes: aiRefinement.notes,
          }
        : {
            enabled: false,
          },
      warnings: this.buildWarnings(history, xausSpot, xauIntraday, xagIntraday, request.includeDependencies ?? true),
      generatedAt: new Date().toISOString(),
    };
    return response;
  }

  async runScheduledSnapshot(trigger: GoldForecastTrigger, scheduledFor: string) {
    const request: GoldForecastDto = {
      currency: GoldForecastCurrency.INR,
      horizonDays: 2,
      historyWindow: 120,
      includeDependencies: true,
      useAi: true,
    };

    const response = await this.buildForecast(request);
    await this.persistRun(trigger, request, response, scheduledFor);
    return response;
  }

  async listRuns(limit = 20) {
    return this.runModel
      .find()
      .sort({ executedAt: -1, createdAt: -1 })
      .limit(Math.min(Math.max(limit, 1), 100))
      .lean()
      .exec();
  }

  async getLatestRun() {
    return this.runModel.findOne().sort({ executedAt: -1, createdAt: -1 }).lean().exec();
  }

  async getRunById(id: string) {
    return this.runModel.findById(id).lean().exec();
  }

  async generateForecast(request: GoldForecastDto): Promise<ForecastResponse> {
    return this.buildForecast(request);
  }

  private async persistRun(
    trigger: GoldForecastTrigger,
    request: GoldForecastDto,
    response: ForecastResponse,
    scheduledFor?: string,
  ) {
    try {
      await this.runModel.create({
        trigger,
        status: 'success',
        currency: request.currency ?? 'INR',
        scheduledFor,
        executedAt: new Date().toISOString(),
        request: {
          horizonDays: request.horizonDays ?? 2,
          historyWindow: request.historyWindow ?? 120,
          includeDependencies: request.includeDependencies ?? true,
          useAi: request.useAi ?? true,
          anchorPricePerGram24k: request.anchorPricePerGram24k ?? null,
        },
        currentDay: response.currentDay,
        ai: response.ai,
        source: response.source,
        basis: response.basis,
        context: response.context,
        forecast: response.forecast,
        narrative: response.narrative,
        warnings: response.warnings,
        generatedAt: response.generatedAt,
      });
    } catch (error) {
      this.logger.warn(
        `Failed to persist gold forecast run (${trigger}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async fetchHistory(): Promise<HistoryResponse> {
    const response = await axios.get<HistoryResponse>(`${this.baseUrl}/history`, {
      timeout: 10000,
      params: { fresh: Date.now() },
    });
    return response.data;
  }

  private async fetchXausSpot(): Promise<SpotResponse> {
    const response = await axios.get<SpotResponse>(`${this.baseUrl}/spot`, {
      timeout: 10000,
      params: { compact: 1, fresh: Date.now() },
    });
    return response.data;
  }

  private async fetchCarat(currency: string): Promise<CaratResponse> {
    const response = await axios.get<CaratResponse>(`${this.caratBaseUrl}/carat`, {
      timeout: 10000,
      params: { currency },
    });
    return response.data;
  }

  private async fetchIntraday(symbol: 'xau' | 'xag'): Promise<IntradayResponse> {
    const response = await axios.get<IntradayResponse>(`${this.baseUrl}/intraday`, {
      timeout: 10000,
      params: { symbol, hours: 48, fresh: Date.now() },
    });
    return response.data;
  }

  private normalizeCloses(points: HistoryPoint[]) {
    return points
      .filter((point) => typeof point.c === 'number')
      .map((point) => ({
        date: point.d,
        close: point.c,
      }));
  }

  private computeReturns(closes: Array<{ close: number }>) {
    const returns: number[] = [];
    for (let i = 1; i < closes.length; i += 1) {
      const previous = closes[i - 1]?.close;
      const current = closes[i]?.close;
      if (!previous || !current) {
        continue;
      }
      returns.push((current - previous) / previous);
    }
    return returns;
  }

  private computeMomentum(closes: Array<{ close: number }>) {
    const short = this.average(closes.slice(-5).map((point) => point.close));
    const long = this.average(closes.slice(-20).map((point) => point.close));
    if (!Number.isFinite(short) || !Number.isFinite(long) || long === 0) {
      return 0;
    }
    return (short - long) / long;
  }

  private computeVolatility(returns: number[]) {
    if (returns.length === 0) {
      return 0;
    }
    const mean = this.average(returns);
    const variance =
      returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / returns.length;
    return Math.sqrt(variance);
  }

  private computeDependencyScore(
    spot: SpotResponse,
    xauIntraday: IntradayResponse,
    xagIntraday: IntradayResponse,
  ) {
    const goldMomentum = this.computeIntradayMomentum(xauIntraday.points);
    const silverMomentum = this.computeIntradayMomentum(xagIntraday.points);
    const silverRatioBias = spot.gold_silver_ratio ? (spot.gold_silver_ratio - 80) / 800 : 0;
    const reserveBias = spot.cb_net_purchases_tonnes ? Math.min(0.006, spot.cb_net_purchases_tonnes / 50000) : 0;
    const btcBias = spot.btc_usd ? Math.min(0.004, Math.log10(spot.btc_usd) / 1000) : 0;

    return goldMomentum * 0.55 + silverMomentum * 0.18 + silverRatioBias + reserveBias + btcBias;
  }

  private computeIntradayMomentum(points: Array<{ p: number }>) {
    if (points.length < 2) {
      return 0;
    }
    const first = points[0]?.p ?? 0;
    const last = points[points.length - 1]?.p ?? 0;
    if (!first || !last) {
      return 0;
    }
    return (last - first) / first;
  }

  private linearRegressionSlope(values: number[]) {
    const n = values.length;
    if (n < 2) {
      return 0;
    }
    const xMean = (n - 1) / 2;
    const yMean = this.average(values);
    let numerator = 0;
    let denominator = 0;

    for (let i = 0; i < n; i += 1) {
      const x = i - xMean;
      const y = values[i] - yMean;
      numerator += x * y;
      denominator += x * x;
    }

    return denominator === 0 ? 0 : numerator / denominator;
  }

  private composeDailyDrift(
    trendScore: number,
    momentumScore: number,
    volatilityScore: number,
    dependencyScore: number,
    day: number,
  ) {
    const shortHorizonDecay = day === 1 ? 1 : 0.85;
    const meanReversion = -Math.sign(momentumScore) * Math.min(0.0015, Math.abs(momentumScore) * 0.15);
    const trendComponent = trendScore * 0.75;
    const momentumComponent = momentumScore * 0.55 * shortHorizonDecay;
    const dependencyComponent = dependencyScore * 0.35;
    const volatilityDrag = -Math.min(0.0015, volatilityScore * 0.03);

    return trendComponent + momentumComponent + dependencyComponent + meanReversion + volatilityDrag;
  }

  private classifyDirection(drift: number) {
    if (drift > 0.001) {
      return 'bullish';
    }
    if (drift < -0.001) {
      return 'bearish';
    }
    return 'flat';
  }

  private buildNarrative(
    forecast: ForecastPoint[],
    trendScore: number,
    momentumScore: number,
    volatilityScore: number,
    dependencyScore: number,
    spot: SpotResponse,
    currency: string,
    currentPerGram24k: number,
  ) {
    const dayOne = forecast[0];
    const dayTwo = forecast[1];
    const trendLabel = trendScore > 0 ? 'uptrend' : trendScore < 0 ? 'downtrend' : 'sideways';
    const dependencyLabel =
      dependencyScore > 0.002 ? 'bullish dependencies' : dependencyScore < -0.002 ? 'bearish dependencies' : 'mixed dependencies';
    const volatilityLabel =
      volatilityScore > 0.015 ? 'elevated volatility' : volatilityScore > 0.008 ? 'moderate volatility' : 'quiet conditions';

    return [
      `The model sees a ${trendLabel} with ${volatilityLabel} and ${dependencyLabel}.`,
      `Latest market anchor is ${this.round(currentPerGram24k)} ${currency}/gram for 24K gold.`,
      dayOne
        ? `Day 1 forecast: ${dayOne.forecastPerGram24k} ${currency}/gram (${dayOne.direction}, ${dayOne.changePct}% vs today).`
        : '',
      dayTwo
        ? `Day 2 forecast: ${dayTwo.forecastPerGram24k} ${currency}/gram (${dayTwo.direction}, ${dayTwo.changePct}% vs today).`
        : '',
      `This is a heuristic forecast built from recent daily history and intraday context, not a guaranteed price target.`,
    ]
      .filter(Boolean)
      .join(' ');
  }

  private buildWarnings(
    history: HistoryResponse,
    spot: SpotResponse,
    xauIntraday: IntradayResponse,
    xagIntraday: IntradayResponse,
    includeDependencies: boolean,
  ) {
    const warnings = [
      'Heuristic forecast only. Gold prices can move sharply on macro news, FX changes, and risk events.',
    ];

    if (!includeDependencies) {
      warnings.push('Dependency features were requested to be reduced, so the model leaned more heavily on gold trend alone.');
    }

    if (history.return_1y_pct !== undefined) {
      warnings.push(`XAUS reports a ${history.return_1y_pct}% 1-year return in the history payload.`);
    }

    if (spot.data_state?.status === 'stale') {
      warnings.push('Spot data is stale according to XAUS data_state; treat this as a delayed reading.');
    }

    if ((xauIntraday.points?.length ?? 0) < 10 || (xagIntraday.points?.length ?? 0) < 10) {
      warnings.push('Intraday series is thin, so short-horizon confidence is lower.');
    }

    return warnings;
  }

  private average(values: number[]) {
    if (values.length === 0) {
      return 0;
    }
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  private round(value: number, digits = 2) {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
  }

  private buildPerGramValues(pricePerGram24k: number) {
    const perGram24k = pricePerGram24k;
    const factor22 = 22 / 24;
    const factor18 = 18 / 24;

    return {
      k24: this.round(perGram24k),
      k22: this.round(perGram24k * factor22),
      k18: this.round(perGram24k * factor18),
    };
  }

  private blendForecastWithAi(
    forecast: ForecastPoint[],
    ai: AiRefinementResult,
    currentPerGram24k: number,
  ): ForecastPoint[] {
    const confidenceWeight = this.clamp(0.2 + ai.confidence * 0.35, 0.2, 0.55);

    return forecast.map((point, index) => {
      const aiValue = ai.adjustedPerGram24k[index] ?? point.forecastPerGram24k;
      const blended = point.forecastPerGram24k * (1 - confidenceWeight) + aiValue * confidenceWeight;

      return {
        ...point,
        forecastPerGram24k: this.round(blended),
        lowPerGram24k: this.round(blended * 0.994),
        highPerGram24k: this.round(blended * 1.006),
        changePct: this.round(((blended - currentPerGram24k) / currentPerGram24k) * 100, 2),
        perGram: this.buildPerGramValues(blended),
      };
    });
  }

  private async tryAiRefinement(input: {
    currency: string;
    currentDayDate: string;
    retailPremiumFactor: number;
    currentPerGram24k: number;
    trendScore: number;
    momentumScore: number;
    volatilityScore: number;
    dependencyScore: number;
    forecast: ForecastPoint[];
    xausSpot: SpotResponse;
    history: HistoryResponse;
    xauIntraday: IntradayResponse;
    xagIntraday: IntradayResponse;
  }): Promise<AiRefinementResult | null> {
    const provider = this.resolveAiProvider();
    if (!provider) {
      return null;
    }

    const model = new ChatOpenAI({
      apiKey: provider.apiKey,
      model: provider.model,
      temperature: 0.1,
      maxTokens: 700,
      configuration: {
        baseURL: provider.baseUrl,
      },
    });

    const prompt = {
      currency: input.currency,
      currentDay: {
        date: input.currentDayDate,
        retailPremiumFactor: input.retailPremiumFactor,
        perGram24k: this.round(input.currentPerGram24k),
      },
      signals: {
        trendScore: this.round(input.trendScore, 6),
        momentumScore: this.round(input.momentumScore, 6),
        volatilityScore: this.round(input.volatilityScore, 6),
        dependencyScore: this.round(input.dependencyScore, 6),
        spotUsdOz: this.round(input.xausSpot.spot_usd_oz),
        silverUsdOz: input.xausSpot.silver_usd_oz ? this.round(input.xausSpot.silver_usd_oz) : undefined,
        goldSilverRatio: input.xausSpot.gold_silver_ratio ? this.round(input.xausSpot.gold_silver_ratio) : undefined,
      },
      baselineForecast: input.forecast.map((point) => ({
        date: point.date,
        pricePerGram24k: point.forecastPerGram24k,
      })),
      guidance:
        'Return strict JSON only with keys confidence, adjustedPerGram24k, notes. adjustedPerGram24k must be an array matching baselineForecast length. Confidence must be a number from 0 to 1. Use the baseline as the anchor and only make modest adjustments unless the signals strongly justify a larger move.',
    };

    try {
      const response = await model.invoke([
        new SystemMessage(
          'You are a gold market calibration assistant. You do not invent prices. You only adjust a baseline forecast using the provided signals and return strict JSON.',
        ),
        new HumanMessage(JSON.stringify(prompt)),
      ]);

      const content = this.normalizeModelContent(response.content);
      const parsed = this.safeJsonParse(content) as
        | {
            confidence?: unknown;
            adjustedPerGram24k?: unknown;
            notes?: unknown;
          }
        | null;

      const adjustedPerGram24k = Array.isArray(parsed?.adjustedPerGram24k)
        ? parsed.adjustedPerGram24k
            .map((value) => Number(value))
            .filter((value) => Number.isFinite(value) && value > 0)
        : [];

      if (adjustedPerGram24k.length === 0) {
        return null;
      }

      return {
        provider: this.resolveProviderName(provider.baseUrl),
        model: provider.model,
        confidence: this.clamp(Number(parsed?.confidence ?? 0.5), 0, 1),
        adjustedPerGram24k,
        notes: typeof parsed?.notes === 'string' ? parsed.notes : 'AI calibration applied.',
      };
    } catch {
      return null;
    }
  }

  private resolveAiProvider():
    | { provider: 'huggingface' | 'nvidia'; baseUrl: string; apiKey: string; model: string }
    | null {
    const hfKey = process.env.HF_TOKEN ?? process.env.HF_API_KEY;
    if (hfKey) {
      return {
        provider: 'huggingface',
        baseUrl: 'https://router.huggingface.co/v1',
        apiKey: hfKey,
        model: process.env.GOLD_AI_MODEL ?? process.env.HF_MODEL ?? 'deepseek-ai/DeepSeek-V3-0324',
      };
    }

    const nvidiaKey = process.env.NVIDIA_API_KEY ?? process.env.NVIDIA;
    if (nvidiaKey) {
      return {
        provider: 'nvidia',
        baseUrl: 'https://integrate.api.nvidia.com/v1',
        apiKey: nvidiaKey,
        model: process.env.GOLD_AI_MODEL ?? process.env.NVIDIA_MODEL ?? 'meta/llama-3.3-70b-instruct',
      };
    }

    return null;
  }

  private resolveProviderName(baseUrl: string) {
    if (baseUrl.includes('huggingface')) {
      return 'huggingface';
    }
    if (baseUrl.includes('nvidia')) {
      return 'nvidia';
    }
    return 'ai';
  }

  private normalizeModelContent(content: unknown) {
    if (typeof content === 'string') {
      return content;
    }

    if (Array.isArray(content)) {
      return content
        .map((part) =>
          typeof part === 'string'
            ? part
            : typeof part === 'object' && part !== null && 'text' in part
              ? String((part as { text?: unknown }).text ?? '')
              : JSON.stringify(part),
        )
        .join('');
    }

    return JSON.stringify(content);
  }

  private safeJsonParse(raw: string) {
    const trimmed = raw.trim();
    const cleaned = trimmed
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/, '');

    try {
      return JSON.parse(cleaned);
    } catch {
      const start = cleaned.indexOf('{');
      const end = cleaned.lastIndexOf('}');
      if (start >= 0 && end > start) {
        try {
          return JSON.parse(cleaned.slice(start, end + 1));
        } catch {
          return null;
        }
      }
      return null;
    }
  }

  private clamp(value: number, min: number, max: number) {
    if (!Number.isFinite(value)) {
      return min;
    }
    return Math.min(max, Math.max(min, value));
  }

  private resolveRetailPremiumFactor(currency: string) {
    const envKey = `${currency.toUpperCase()}_RETAIL_PREMIUM_FACTOR`;
    const configured = this.configuredNumber(envKey);
    if (configured !== null) {
      return configured;
    }

    if (currency.toUpperCase() === 'INR') {
      return 1.158;
    }

    return 1;
  }

  private configuredNumber(key: string) {
    const raw = process.env[key];
    if (!raw) {
      return null;
    }

    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  private parseDecimal(value: string) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private addDays(dateLike: string, days: number) {
    const date = new Date(dateLike);
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
  }

  private extractDate(value?: string) {
    if (!value) {
      return null;
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return null;
    }

    return date.toISOString().slice(0, 10);
  }
}
