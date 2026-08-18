import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RemoteAgentController } from './remote-agent.controller';
import { RemoteAgentService } from './remote-agent.service';

@Module({
  imports: [ConfigModule],
  controllers: [RemoteAgentController],
  providers: [RemoteAgentService],
})
export class RemoteAgentModule {}
