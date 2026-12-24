import { Module } from '@nestjs/common';
import { WhatsNewController } from './infrastructure/http/whats-new.controller';

@Module({
  controllers: [WhatsNewController],
})
export class WhatsNewModule {}
