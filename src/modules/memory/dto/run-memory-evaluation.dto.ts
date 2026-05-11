import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, Max, Min, MaxLength } from 'class-validator';

export class RunMemoryEvaluationDto {
  @ApiProperty({
    description: '评测数据集 ID',
    example: '95c4d0a1-0eb4-4f79-8094-d0e9dd01a2c7',
  })
  @IsUUID('4', { message: 'datasetId 必须是合法 UUID' })
  datasetId!: string;

  @ApiPropertyOptional({
    description: '本次评测运行名称',
    example: '回归评测 2026-03-25',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({
    description: '是否允许使用缓存，默认 false',
    example: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined) {
      return undefined;
    }
    return value === 'true' || value === true;
  })
  @IsBoolean()
  useCache?: boolean;

  @ApiPropertyOptional({
    description: '最多评测多少条样本，默认全部，最大 200',
    example: 50,
  })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(200)
  limitItems?: number;
}
