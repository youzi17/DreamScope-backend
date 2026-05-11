import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserProfile } from '../entities/user-profile.entity';
import { UserService } from '../../user/user.service';
import { UpdateProfileMemoryDto } from '../dto/update-profile-memory.dto';
import { ResolvedUserProfileDto } from '../dto/profile-memory-response.dto';
import { ContextCacheService } from './context-cache.service';

@Injectable()
export class ProfileMemoryService {
  private readonly logger = new Logger(ProfileMemoryService.name);

  constructor(
    @InjectRepository(UserProfile)
    private readonly userProfileRepository: Repository<UserProfile>,
    private readonly userService: UserService,
    private readonly contextCacheService: ContextCacheService,
  ) {}

  async getResolvedProfile(userId: string): Promise<ResolvedUserProfileDto> {
    const user = await this.userService.findById(userId);
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    const profile = await this.userProfileRepository.findOne({
      where: { userId },
    });

    return {
      userId: user.id,
      phone: user.phone,
      nickname: user.nickname,
      avatar: user.avatar,
      birthday: profile?.birthday ?? null,
      age: this.calculateAge(profile?.birthday ?? null),
      gender: profile?.gender ?? null,
      displayName: profile?.displayName ?? null,
      preferredStyle: profile?.preferredStyle ?? null,
      preferencesJson: profile?.preferencesJson ?? {},
      profileVersion: profile?.profileVersion ?? 1,
      createdAt: profile?.createdAt ?? null,
      updatedAt: profile?.updatedAt ?? null,
    };
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileMemoryDto,
  ): Promise<ResolvedUserProfileDto> {
    const user = await this.userService.findById(userId);
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    let profile = await this.userProfileRepository.findOne({
      where: { userId },
    });

    if (!profile) {
      profile = this.userProfileRepository.create({
        userId,
        birthday: null,
        gender: null,
        displayName: null,
        preferredStyle: null,
        preferencesJson: {},
        profileVersion: 1,
      });
    }

    const nextPreferences =
      dto.preferencesJson !== undefined
        ? dto.preferencesJson
        : profile.preferencesJson ?? {};

    Object.assign(profile, {
      birthday: dto.birthday ?? profile.birthday,
      gender: dto.gender ?? profile.gender,
      displayName: dto.displayName ?? profile.displayName,
      preferredStyle: dto.preferredStyle ?? profile.preferredStyle,
      preferencesJson: nextPreferences,
      profileVersion: (profile.profileVersion ?? 1) + 1,
    });

    await this.userProfileRepository.save(profile);
    await this.contextCacheService.invalidateByUser(userId);
    this.logger.log(`用户画像已更新: userId=${userId}`);
    return this.getResolvedProfile(userId);
  }

  async buildProfileContext(userId: string): Promise<string | null> {
    const profile = await this.getResolvedProfile(userId);
    const parts: string[] = [];

    if (profile.displayName) {
      parts.push(`用户展示名：${profile.displayName}`);
    }
    if (profile.age !== null) {
      parts.push(`用户年龄：${profile.age}`);
    }
    if (profile.gender) {
      parts.push(`用户性别：${profile.gender}`);
    }
    if (profile.preferredStyle) {
      parts.push(`偏好解析风格：${profile.preferredStyle}`);
    }
    if (Object.keys(profile.preferencesJson).length > 0) {
      parts.push(
        `用户偏好补充：${JSON.stringify(profile.preferencesJson)}`,
      );
    }

    return parts.length > 0 ? parts.join('\n') : null;
  }

  private calculateAge(birthday: string | null): number | null {
    if (!birthday) {
      return null;
    }

    const birthDate = new Date(`${birthday}T00:00:00Z`);
    if (Number.isNaN(birthDate.getTime())) {
      return null;
    }

    const today = new Date();
    let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
    const hasHadBirthdayThisYear =
      today.getUTCMonth() > birthDate.getUTCMonth() ||
      (today.getUTCMonth() === birthDate.getUTCMonth() &&
        today.getUTCDate() >= birthDate.getUTCDate());

    if (!hasHadBirthdayThisYear) {
      age -= 1;
    }

    return age >= 0 ? age : null;
  }
}
