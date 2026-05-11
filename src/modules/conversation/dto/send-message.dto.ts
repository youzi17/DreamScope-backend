import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class SendMessageDto {
  @ApiProperty({
    description: '追问内容',
    example: '水在拉康理论中还有什么含义？',
  })
  @IsString()
  @MinLength(1, { message: '消息内容不能为空' })
  content!: string;
}
