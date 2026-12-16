import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { setupApp, setupSwagger } from './setup-app';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  setupApp(app);
  if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true') setupSwagger(app);
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 4000));
}
bootstrap();
