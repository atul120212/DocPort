import './db/load-env';
import { validateProduction } from './production';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { PiiSafeJsonLogger } from './common/logger.service';

async function bootstrap() {
  validateProduction(process.env);
  const app = await NestFactory.create(AppModule, {
    logger: new PiiSafeJsonLogger(),
  });

  app.use(helmet());
  app.use(cookieParser());

  const corsOrigins = (process.env.CORS_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) return cb(null, true);
      const allowed = corsOrigins.some((pattern) => {
        if (pattern.includes('*')) {
          const regex = new RegExp(`^${pattern.replace(/\./g, '\\.').replace(/\*/g, '.*')}$`);
          return regex.test(origin);
        }
        return pattern === origin;
      });
      return cb(null, allowed);
    },
    credentials: true,
  });

  app.setGlobalPrefix('api/v1', { exclude: ['/'] });

  const config = new DocumentBuilder()
    .setTitle('Aligarh Doctor Finder API')
    .setDescription('Production REST API for Aligarh Doctor Finder (Release 1)')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = Number(process.env.PORT || process.env.API_PORT || 4000);
  if (process.env.MYDOC_LOCAL === '1') await app.listen(port, '127.0.0.1');
  else await app.listen(port);
  process.stdout.write(
    JSON.stringify({ level: 'info', msg: `API listening on port ${port}` }) + '\n',
  );
}

bootstrap();
