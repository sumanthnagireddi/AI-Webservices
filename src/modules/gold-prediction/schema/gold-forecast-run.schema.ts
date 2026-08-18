import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type GoldForecastRunDocument = GoldForecastRun & Document;

export type GoldForecastTrigger =
  | 'manual'
  | 'scheduled-morning'
  | 'scheduled-evening'
  | 'startup';

export type GoldForecastRunStatus = 'success' | 'failed';

@Schema({ _id: false })
export class GoldForecastCurrentDay {
  @Prop()
  date: string;

  @Prop()
  currency: string;

  @Prop()
  retailPremiumFactor: number;

  @Prop({ type: Object })
  perGram: Record<string, number>;
}

@Schema({ _id: false })
export class GoldForecastPoint {
  @Prop()
  date: string;

  @Prop()
  forecastPerGram24k: number;

  @Prop()
  lowPerGram24k: number;

  @Prop()
  highPerGram24k: number;

  @Prop()
  changePct: number;

  @Prop()
  direction: 'bullish' | 'bearish' | 'flat';

  @Prop({ type: Object })
  perGram: Record<string, number>;
}

@Schema({ _id: false })
export class GoldForecastAiSnapshot {
  @Prop({ default: false })
  enabled: boolean;

  @Prop()
  provider?: string;

  @Prop()
  model?: string;

  @Prop()
  confidence?: number;

  @Prop({ type: [Number], default: [] })
  baselinePerGram24k?: number[];

  @Prop({ type: [Number], default: [] })
  adjustedPerGram24k?: number[];

  @Prop()
  notes?: string;
}

@Schema({ _id: false })
export class GoldForecastRunContext {
  @Prop()
  spotUsdOz: number;

  @Prop()
  silverUsdOz?: number;

  @Prop()
  goldSilverRatio?: number;

  @Prop()
  btcUsd?: number;

  @Prop()
  btcGoldOz?: number;

  @Prop()
  goldMarketCapUsd?: number;

  @Prop()
  centralBankReservesTonnes?: number;

  @Prop()
  netCentralBankPurchasesTonnes?: number;
}

@Schema({ _id: false })
export class GoldForecastRunBasis {
  @Prop()
  lastCloseUsdOz: number;

  @Prop()
  historyWindow: number;

  @Prop()
  trendScore: number;

  @Prop()
  momentumScore: number;

  @Prop()
  volatilityScore: number;

  @Prop()
  dependencyScore: number;
}

@Schema({ _id: false })
export class GoldForecastRunSource {
  @Prop()
  history: string;

  @Prop()
  spot: string;

  @Prop()
  carat: string;

  @Prop()
  intradayXau: string;

  @Prop()
  intradayXag: string;
}

@Schema({ timestamps: true, collection: 'gold_forecast_runs' })
export class GoldForecastRun {
  @Prop({ required: true })
  trigger: GoldForecastTrigger;

  @Prop({ required: true })
  status: GoldForecastRunStatus;

  @Prop({ required: true })
  currency: string;

  @Prop()
  scheduledFor?: string;

  @Prop()
  executedAt: string;

  @Prop({ type: Object })
  request: Record<string, unknown>;

  @Prop({ type: Object })
  currentDay: GoldForecastCurrentDay;

  @Prop({ type: Object })
  ai?: GoldForecastAiSnapshot;

  @Prop({ type: Object })
  source: GoldForecastRunSource;

  @Prop({ type: Object })
  basis: GoldForecastRunBasis;

  @Prop({ type: Object })
  context: GoldForecastRunContext;

  @Prop({ type: [Object], default: [] })
  forecast: GoldForecastPoint[];

  @Prop()
  narrative: string;

  @Prop({ type: [String], default: [] })
  warnings: string[];

  @Prop()
  generatedAt: string;

  @Prop()
  errorMessage?: string;
}

export const GoldForecastRunSchema = SchemaFactory.createForClass(GoldForecastRun);
