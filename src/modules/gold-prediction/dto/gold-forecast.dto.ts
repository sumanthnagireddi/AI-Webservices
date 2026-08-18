import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsNumber,
  Max,
  Min,
} from 'class-validator';

export enum GoldForecastCurrency {
  USD = 'USD',
  EUR = 'EUR',
  GBP = 'GBP',
  INR = 'INR',
  AED = 'AED',
}

export class GoldForecastDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2)
  horizonDays?: number;

  @IsOptional()
  @IsEnum(GoldForecastCurrency)
  currency?: GoldForecastCurrency;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(20)
  @Max(365)
  historyWindow?: number;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  includeDependencies?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  useAi?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  anchorPricePerGram24k?: number;
}
