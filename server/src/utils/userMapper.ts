import { getDb } from '../db/index.js';
import type { UserProfile, UserRole, UserSummary } from '@vtop/shared';

export const onlineUserIds = new Set<string>();

export interface UserRow {
  id: string;
  username: string;
  email: string;
  phone: string | null;
  display_name: string;
  avatar_url: string | null;
  cover_url: string | null;
  bio: string | null;
  location: string | null;
  work: string | null;
  education: string | null;
  website: string | null;
  social_links_json: string;
  birth_year: number | null;
  role: UserRole;
  verified: number;
  show_online_status: number;
  show_live_history: number;
  show_supporter_rank: number;
  user_level: number;
  creator_level: number;
  crown_level?: number;
  crown_enabled?: number;
  crown_last_free_at?: string | null;
  last_seen_at: string | null;
  created_at: string;
}

export function mapUserSummary(row: Partial<UserRow> & { id: string; username: string; display_name: string }): UserSummary {
  const showOnline = row.show_online_status !== 0;
  let crownLevel = row.crown_level;
  let crownEnabled = row.crown_enabled;
  let crownLastFreeAt = row.crown_last_free_at;
  if (crownLevel === undefined) {
    try {
      const db = getDb();
      const extra = db
        .prepare('SELECT crown_level, crown_enabled, crown_last_free_at, user_level FROM users WHERE id = ?')
        .get(row.id) as { crown_level?: number; crown_enabled?: number; crown_last_free_at?: string | null; user_level?: number } | undefined;
      if (extra) {
        crownLevel = extra.crown_level ?? 0;
        crownEnabled = extra.crown_enabled ?? 1;
        crownLastFreeAt = extra.crown_last_free_at ?? null;
        if (!row.user_level && extra.user_level) row.user_level = extra.user_level;
      }
    } catch {
      crownLevel = 0;
      crownEnabled = 1;
    }
  }
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url || null,
    verified: Boolean(row.verified),
    role: (row.role as UserRole) || 'user',
    isOnline: showOnline ? onlineUserIds.has(row.id) : false,
    lastSeenAt: showOnline ? row.last_seen_at || null : null,
    creatorLevel: row.creator_level || 1,
    userLevel: row.user_level || 1,
    crownLevel: crownLevel ?? 0,
    crownEnabled: crownEnabled !== 0,
    crownLastFreeAt: crownLastFreeAt || null,
  };
}

export function isBlockedBetween(userA: string, userB: string): boolean {
  if (!userA || !userB || userA === userB) return false;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT 1 FROM user_relations
       WHERE relation_type = 'block'
         AND ((user_id = ? AND target_user_id = ?) OR (user_id = ? AND target_user_id = ?))
       LIMIT 1`,
    )
    .get(userA, userB, userB, userA);
  return Boolean(row);
}

export function areFriends(userA: string, userB: string): boolean {
  if (!userA || !userB || userA === userB) return false;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT 1 FROM friendships
       WHERE status = 'accepted'
         AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
       LIMIT 1`,
    )
    .get(userA, userB, userB, userA);
  return Boolean(row);
}

export function getBlockedUserIds(viewerId?: string): string[] {
  if (!viewerId) return [];
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT CASE WHEN user_id = ? THEN target_user_id ELSE user_id END AS other_id
       FROM user_relations
       WHERE relation_type = 'block' AND (user_id = ? OR target_user_id = ?)`,
    )
    .all(viewerId, viewerId, viewerId) as Array<{ other_id: string }>;
  return rows.map((r) => r.other_id);
}

export function buildUserProfile(row: UserRow, viewerId?: string): UserProfile {
  const db = getDb();
  const friendCount = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM friendships
         WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)`,
      )
      .get(row.id, row.id) as { c: number }
  ).c;

  const followerCount = (
    db.prepare('SELECT COUNT(*) as c FROM follows WHERE following_id = ?').get(row.id) as { c: number }
  ).c;

  const followingCount = (
    db.prepare('SELECT COUNT(*) as c FROM follows WHERE follower_id = ?').get(row.id) as { c: number }
  ).c;

  let friendshipStatus: UserProfile['friendshipStatus'] = 'none';
  let isFollowing = false;
  let isBlocked = false;
  let isMuted = false;
  let isRestricted = false;
  let mutualFriendCount = 0;

  if (viewerId && viewerId !== row.id) {
    const fs = db
      .prepare(
        `SELECT requester_id, status FROM friendships
         WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
         LIMIT 1`,
      )
      .get(viewerId, row.id, row.id, viewerId) as { requester_id: string; status: string } | undefined;

    if (fs?.status === 'accepted') friendshipStatus = 'friends';
    else if (fs?.status === 'pending') {
      friendshipStatus = fs.requester_id === viewerId ? 'outgoing_request' : 'incoming_request';
    }

    isFollowing = Boolean(
      db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(viewerId, row.id),
    );

    const rels = db
      .prepare('SELECT relation_type FROM user_relations WHERE user_id = ? AND target_user_id = ?')
      .all(viewerId, row.id) as Array<{ relation_type: string }>;
    for (const r of rels) {
      if (r.relation_type === 'block') isBlocked = true;
      if (r.relation_type === 'mute') isMuted = true;
      if (r.relation_type === 'restrict') isRestricted = true;
    }

    mutualFriendCount = (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM (
            SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS fid
            FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)
          ) a INNER JOIN (
            SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS fid
            FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)
          ) b ON a.fid = b.fid`,
        )
        .get(viewerId, viewerId, viewerId, row.id, row.id, row.id) as { c: number }
    ).c;
  }

  let socialLinks: Record<string, string> = {};
  try {
    socialLinks = JSON.parse(row.social_links_json || '{}');
  } catch {
    socialLinks = {};
  }

  return {
    ...mapUserSummary(row),
    ...(viewerId === row.id ? { email: row.email, phone: row.phone } : {}),
    coverUrl: row.cover_url || null,
    bio: row.bio || null,
    location: row.location || null,
    work: row.work || null,
    education: row.education || null,
    website: row.website || null,
    socialLinks,
    birthYear: row.birth_year || null,
    showOnlineStatus: Boolean(row.show_online_status),
    showLiveHistory: Boolean(row.show_live_history),
    showSupporterRank: Boolean(row.show_supporter_rank),
    friendCount,
    followerCount,
    followingCount,
    mutualFriendCount,
    friendshipStatus,
    isFollowing,
    isBlocked,
    isMuted,
    isRestricted,
    createdAt: row.created_at,
  };
}
