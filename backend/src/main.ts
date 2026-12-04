import 'reflect-metadata';
import { ApiController, database } from './api';
import { Controller, Get, Module, Injectable, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';

@Injectable()
class Database extends PrismaClient implements OnModuleDestroy {
  async onModuleDestroy() { await this.$disconnect(); await database.$disconnect(); }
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
