import { NestFactory, Reflector } from '@nestjs/core';
import {
  ValidationPipe,
  Logger,
  ClassSerializerInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');

  // 全局前缀：所有接口以 /api 开头
  app.setGlobalPrefix('api');

  // Cookie 解析中间件：让 req.cookies 可用（refresh_token 通过 HttpOnly Cookie 传输）
  app.use(cookieParser());

  // 全局验证管道：自动校验 DTO 中的 class-validator 装饰器
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // 自动剥离 DTO 中未定义的字段（防止恶意字段注入）
      forbidNonWhitelisted: true, // 如果有未定义字段直接报错
      transform: true, // 自动类型转换（比如 string → number）
    }),
  );

  // 全局异常过滤器：统一错误响应格式
  app.useGlobalFilters(new GlobalExceptionFilter());

  // 全局响应拦截器：统一成功响应格式
  app.useGlobalInterceptors(
    new ClassSerializerInterceptor(app.get(Reflector)),
    new TransformInterceptor(),
  );

  const configService = app.get(ConfigService);

  // CORS 跨域配置：credentials: true 让浏览器携带 Cookie
  const corsOrigin = configService.get<string>('CORS_ORIGIN');
  app.enableCors({
    origin: corsOrigin ?? true,
    credentials: true, // 必须开启，否则浏览器不会发送 Cookie
  });

  // Swagger 文档配置
  const swaggerConfig = new DocumentBuilder()
    .setTitle('DreamScope API')
    .setDescription('AI 梦境解析平台接口文档')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = configService.get<number>('PORT', 3000);
  await app.listen(port);
  logger.log(`应用启动成功: http://localhost:${port}`);
  logger.log(`Swagger 文档: http://localhost:${port}/api/docs`);
}
bootstrap();
