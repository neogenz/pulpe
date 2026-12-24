import { Global, Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { CacheService } from './cache.service';

@Global()
@Module({
  imports: [CacheModule.register({ ttl: 30_000 })],
  providers: [CacheService],
  exports: [CacheService],
})
export class AppCacheModule {}
