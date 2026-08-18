import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { GoldPredictionController } from './gold-prediction.controller';
import { GoldPredictionService } from './gold-prediction.service';
import { GoldForecastRun, GoldForecastRunSchema } from './schema/gold-forecast-run.schema';
import { GoldPredictionSchedulerService } from './gold-prediction.scheduler';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: GoldForecastRun.name, schema: GoldForecastRunSchema },
    ]),
  ],
  controllers: [GoldPredictionController],
  providers: [GoldPredictionService, GoldPredictionSchedulerService],
})
export class GoldPredictionModule {}
