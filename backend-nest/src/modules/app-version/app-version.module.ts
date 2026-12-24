import { Module } from '@nestjs/common';
import { AppVersionController } from './app-version.controller';
import { IosVersionGateService } from './ios-version-gate.service';

@Module({
  controllers: [AppVersionController],
  providers: [IosVersionGateService],
})
export class AppVersionModule {}
