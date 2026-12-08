import { Router } from 'express';
import { getDb } from '../../db/index.js';
import { mapUserSummary } from '../../utils/userMapper.js';

export const rankingsRouter = Router();

rankingsRouter.get('/', (req, res) => {
  const db = getDb();
  const period = req.query.period === 'week' ? '-7 days' : req.query.period === 'month' ? '-30 days' : '-1 day';

  const topStreamers = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.creator_level,
              COALESCE(SUM(gt.total_coins), 0) as score
       FROM users u
       LEFT JOIN gift_transactions gt ON gt.recipient_id = u.id AND gt.created_at >= datetime('now', ?)
       WHERE u.status = 'active'
       GROUP BY u.id
       HAVING score > 0
       ORDER BY score DESC
       LIMIT 20`,
    )
    .all(period) as any[];

  const topPk = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.creator_level,
              COUNT(pk.id) as wins
       FROM users u
       JOIN pk_battles pk ON (pk.host_a_id = u.id AND pk.winner_team = 'A') OR (pk.host_b_id = u.id AND pk.winner_team = 'B')
       WHERE pk.state = 'COMPLETED'
       GROUP BY u.id
       ORDER BY wins DESC
       LIMIT 20`,
    )
    .all() as any[];

  const topCreators = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.creator_level,
              (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) as followers
       FROM users u
       WHERE u.status = 'active'
       ORDER BY followers DESC, u.creator_level DESC
       LIMIT 20`,
    )
    .all() as any[];

  // Opt-in top supporters only (respects user privacy flag show_supporter_rank = 1)
  const topSupporters = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.user_level,
              SUM(gt.total_coins) as score
       FROM gift_transactions gt
       JOIN users u ON u.id = gt.sender_id
       WHERE u.show_supporter_rank = 1 AND gt.created_at >= datetime('now', ?)
       GROUP BY u.id
       ORDER BY score DESC
       LIMIT 20`,
    )
    .all(period) as any[];

  // Trending hashtags from recent posts
  const recentPosts = db
    .prepare("SELECT hashtags_json FROM posts WHERE is_deleted = 0 AND is_draft = 0 ORDER BY created_at DESC LIMIT 200")
    .all() as Array<{ hashtags_json: string }>;
  const tagCounts = new Map<string, number>();
  for (const p of recentPosts) {
    try {
      const arr = JSON.parse(p.hashtags_json || '[]') as string[];
      for (const t of arr) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    } catch {
      // ignore
    }
  }
  const trendingHashtags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([tag, count]) => ({ tag, count }));

  res.json({
    topStreamers: topStreamers.map((r) => ({ user: mapUserSummary(r), score: Number(r.score) })),
    topPk: topPk.map((r) => ({ user: mapUserSummary(r), wins: Number(r.wins) })),
    topCreators: topCreators.map((r) => ({ user: mapUserSummary(r), followers: Number(r.followers) })),
    topSupporters: topSupporters.map((r) => ({ user: mapUserSummary(r), score: Number(r.score) })),
    trendingHashtags,
  });
});
