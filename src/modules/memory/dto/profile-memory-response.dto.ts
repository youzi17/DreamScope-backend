export interface ResolvedUserProfileDto {
  userId: string;
  phone: string;
  nickname: string | null;
  avatar: string | null;
  birthday: string | null;
  age: number | null;
  gender: string | null;
  displayName: string | null;
  preferredStyle: string | null;
  preferencesJson: Record<string, unknown>;
  profileVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
}
