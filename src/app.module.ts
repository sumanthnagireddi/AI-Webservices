import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AgentPlatformModule } from './modules/agent/agent.module';
import { AiModule } from './modules/ai/ai.module';
import { RemoteAgentModule } from './modules/remote-agent/remote-agent.module';
import { GoldPredictionModule } from './modules/gold-prediction/gold-prediction.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('MONGODB_URI'),
      }),
      inject: [ConfigService],
    }),
    AiModule,
    AgentPlatformModule,
    RemoteAgentModule,
    GoldPredictionModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
