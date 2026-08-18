import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { GoldPredictionService } from './gold-prediction.service';

type GoldForecastSlot = 'scheduled-morning' | 'scheduled-evening';

@Injectable()
export class GoldPredictionSchedulerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(GoldPredictionSchedulerService.name);
  private readonly istOffsetMinutes = 330;
  private readonly timers = new Map<GoldForecastSlot, NodeJS.Timeout>();

  constructor(private readonly goldPredictionService: GoldPredictionService) {}

  onApplicationBootstrap() {
    this.scheduleSlot('scheduled-morning', 9);
    this.scheduleSlot('scheduled-evening', 21);
    this.logger.log('Gold forecast scheduler initialized for 09:00 and 21:00 IST.');
  }

  onModuleDestroy() {
    for (const timeout of this.timers.values()) {
      clearTimeout(timeout);
    }
    this.timers.clear();
  }

  private scheduleSlot(slot: GoldForecastSlot, hour: number) {
    const target = this.nextIstRun(hour);
    const delay = Math.max(target.getTime() - Date.now(), 1000);

    const timeout = setTimeout(async () => {
      try {
        await this.goldPredictionService.runScheduledSnapshot(slot, target.toISOString());
        this.logger.log(`Gold forecast snapshot completed for ${slot} at ${target.toISOString()}`);
      } catch (error) {
        this.logger.error(
          `Gold forecast snapshot failed for ${slot}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      } finally {
        this.scheduleSlot(slot, hour);
      }
    }, delay);

    const previous = this.timers.get(slot);
    if (previous) {
      clearTimeout(previous);
    }

    this.timers.set(slot, timeout);
  }

  private nextIstRun(hour: number) {
    const now = new Date();
    const istNow = new Date(now.getTime() + this.istOffsetMinutes * 60_000);
    const targetIst = new Date(istNow);
    targetIst.setHours(hour, 0, 0, 0);

    if (targetIst.getTime() <= istNow.getTime()) {
      targetIst.setDate(targetIst.getDate() + 1);
    }

    return new Date(targetIst.getTime() - this.istOffsetMinutes * 60_000);
  }
}
