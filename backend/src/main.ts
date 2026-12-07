import 'reflect-metadata';
import {deliverOfficeEmail} from './office-email';
import {officeMaintenance} from './office-maintenance';
import { ApiController, database } from './api';
import { Controller, Get, Module, Injectable, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';

@Injectable()
class Database extends PrismaClient implements OnModuleDestroy {
  private timer?:ReturnType<typeof setInterval>;
  private running?:Promise<void>;
  onModuleInit(){if(process.env.OFFICE_MAINTENANCE_ENABLED!=='true')return;const tick=()=>{if(this.running)return;this.running=officeMaintenance(this).then(()=>deliverOfficeEmail(this)).catch(()=>{console.error('Office maintenance failed; retry on next tick')}).finally(()=>{this.running=undefined})};tick();this.timer=setInterval(tick,60000);this.timer.unref();}
  async onModuleDestroy() { if(this.timer)clearInterval(this.timer);await this.running;await this.$disconnect(); await database.$disconnect(); }
}
@Controller('health')
class HealthController {
  constructor(private readonly db: Database) {}
  @Get()
  async check() {
    try { await this.db.$queryRaw`SELECT 1`; }
    catch { throw new ServiceUnavailableException('Database unavailable'); }
    return { status: 'ok' };
  }
}
@Module({ controllers: [HealthController, ApiController], providers: [Database] })
class AppModule {}
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useBodyParser('json',{limit:'3mb'});
  app.enableShutdownHooks();
  if (process.env.CORS_ORIGIN) app.enableCors({ origin: process.env.CORS_ORIGIN });
  app.setGlobalPrefix('api');
  await app.listen(Number(process.env.PORT || 3001), '0.0.0.0');
}
void bootstrap();
