import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { UserService } from './user.service';
import { UserController } from './user.controller';

/**
 * 用户模块
 *
 * TypeOrmModule.forFeature([User]) 把 User 实体注册到这个模块的作用域内，
 * 这样 UserService 才能通过 @InjectRepository(User) 注入 Repository。
 *
 * exports: [UserService] 让其他模块（比如 AuthModule）可以注入 UserService。
 */
@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [UserController],
  providers: [UserService],
  exports: [UserService],
})
export class UserModule {}
