import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Dream } from './entities/dream.entity';
import { DreamService } from './dream.service';
import { DreamController } from './dream.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Dream])],
  controllers: [DreamController],
  providers: [DreamService],
  exports: [DreamService],
})
export class DreamModule {}
