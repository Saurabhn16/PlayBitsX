import type { CurrentUser, UserSummary } from '@bitlobby/contracts';
import type { User } from '@prisma/client';

export const userSummarySelect = {
  id: true,
  username: true,
  displayName: true,
  avatarColor: true,
} as const;

export function toUserSummary(user: Pick<User, 'id' | 'username' | 'displayName' | 'avatarColor'>): UserSummary {
  return { id: user.id, username: user.username, displayName: user.displayName, avatarColor: user.avatarColor };
}

export function toCurrentUser(user: User): CurrentUser {
  return {
    ...toUserSummary(user),
    email: user.email,
    bio: user.bio,
    createdAt: user.createdAt.toISOString(),
  };
}
