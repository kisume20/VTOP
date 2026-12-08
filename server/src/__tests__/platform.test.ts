import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { resetDbForTests } from '../db/index.js';
import { seedDatabase } from '../db/seed.js';
import { signWebhookPayload } from '../utils/crypto.js';

let app: ReturnType<typeof createApp>;
let adminToken = '';
let userAToken = '';
let userAId = '';
let userBToken = '';
let userBId = '';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  const db = resetDbForTests(':memory:');
  await seedDatabase(db);
  app = createApp();
});

describe('VTOP Platform End-to-End API & Financial Integrity', () => {
  it('1. Health check returns ok', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('2. Auth register, login, sessions, and data export', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      username: 'nguyenvana',
      email: 'vana@vtop.test',
      password: 'Password@123',
      displayName: 'Nguyễn Văn An',
    });
    expect(regA.status).toBe(201);
    userAToken = regA.body.accessToken;
    userAId = regA.body.user.id;

    const regB = await request(app).post('/api/v1/auth/register').send({
      username: 'tranthibinh',
      email: 'binh@vtop.test',
      password: 'Password@123',
      displayName: 'Trần Thị Bình',
    });
    expect(regB.status).toBe(201);
    userBToken = regB.body.accessToken;
    userBId = regB.body.user.id;

    // Login as seeded admin
    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'vtop_admin',
      password: 'Admin@Vtop2026!',
    });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.accessToken;

    const sessions = await request(app).get('/api/v1/auth/sessions').set('Authorization', `Bearer ${userAToken}`);
    expect(sessions.status).toBe(200);
    expect(sessions.body.sessions.length).toBeGreaterThanOrEqual(1);

    const exported = await request(app).get('/api/v1/auth/export-data').set('Authorization', `Bearer ${userAToken}`);
    expect(exported.status).toBe(200);
    expect(exported.body.profile.username).toBe('nguyenvana');
  });

  it('3. Social graph: friend request, accept, and friends list', async () => {
    const reqFriend = await request(app)
      .post(`/api/v1/users/${userBId}/friend-request`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(reqFriend.status).toBe(201);

    const accept = await request(app)
      .post(`/api/v1/users/${userAId}/friend-accept`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(accept.status).toBe(200);
    expect(accept.body.status).toBe('friends');

    const friends = await request(app).get('/api/v1/users/friends/list').set('Authorization', `Bearer ${userAToken}`);
    expect(friends.body.friends.some((f: any) => f.id === userBId)).toBe(true);
  });

  it('4. News Feed: post with poll, reactions, nested comments, and privacy enforcement', async () => {
    const createPost = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        content: 'Hôm nay trời đẹp quá! #VTOP #HaNoi',
        privacy: 'public',
        poll: { question: 'Cuối tuần đi đâu?', options: ['Cà phê', 'Xem phim'] },
      });
    expect(createPost.status).toBe(201);
    const postId = createPost.body.post.id;
    const firstOptId = createPost.body.post.poll.options[0].id;

    // Vote & React
    const vote = await request(app)
      .post(`/api/v1/posts/${postId}/poll/vote`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ optionId: firstOptId });
    expect(vote.body.post.poll.totalVotes).toBe(1);

    const react = await request(app)
      .post(`/api/v1/posts/${postId}/react`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ reaction: 'love' });
    expect(react.body.post.reactionCounts.love).toBe(1);

    // Comment & reply
    const c1 = await request(app)
      .post(`/api/v1/posts/${postId}/comments`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ content: 'Tuyệt vời quá!' });
    expect(c1.status).toBe(201);

    const c2 = await request(app)
      .post(`/api/v1/posts/${postId}/comments`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ content: 'Cảm ơn bạn nhé!', parentId: c1.body.comment.id });
    expect(c2.status).toBe(201);

    const comments = await request(app).get(`/api/v1/posts/${postId}/comments`);
    expect(comments.body.comments[0].replies.length).toBe(1);

    // Private only_me post must NOT be visible to User B
    const privatePost = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ content: 'Nhật ký riêng tư', privacy: 'only_me' });
    const tryView = await request(app)
      .get(`/api/v1/posts/${privatePost.body.post.id}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(tryView.status).toBe(404);
  });

  it('5. Messenger: 1v1 chat, clientMessageId deduplication, edit, react, recall', async () => {
    const conv = await request(app)
      .post('/api/v1/messenger/conversations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ type: 'direct', participantIds: [userBId] });
    expect(conv.status).toBe(201);
    const convId = conv.body.conversationId;

    const clientMsgId = 'msg-dedup-001';
    const m1 = await request(app)
      .post(`/api/v1/messenger/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ clientMessageId: clientMsgId, content: 'Chào Bình!' });
    expect(m1.status).toBe(201);

    // Retry with same clientMessageId -> deduplicated
    const m1Dup = await request(app)
      .post(`/api/v1/messenger/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ clientMessageId: clientMsgId, content: 'Chào Bình!' });
    expect(m1Dup.status).toBe(200);
    expect(m1Dup.body.deduplicated).toBe(true);
    expect(m1Dup.body.message.id).toBe(m1.body.message.id);

    const recall = await request(app)
      .post(`/api/v1/messenger/messages/${m1.body.message.id}/recall`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(recall.body.message.isRecalled).toBe(true);
  });

  it('6. Wallet HMAC webhook, Live, PK Battle & Atomic Idempotent Gift Scoring', async () => {
    // Load wallet & packages
    const walletRes = await request(app).get('/api/v1/wallet').set('Authorization', `Bearer ${userBToken}`);
    expect(walletRes.status).toBe(200);
    const pack = walletRes.body.packages[1]; // 350 + 20 = 370 coins

    // Create checkout order
    const checkout = await request(app)
      .post('/api/v1/wallet/checkout')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ packageId: pack.id, idempotencyKey: 'checkout-key-0001' });
    expect(checkout.status).toBe(201);
    const orderId = checkout.body.order.id;

    // Bad webhook signature must be rejected (401)
    const badWh = await request(app)
      .post('/api/v1/wallet/webhook')
      .set('x-vtop-signature', 'invalid-sig')
      .send({ orderId, event: 'payment.succeeded' });
    expect(badWh.status).toBe(401);

    // Valid HMAC webhook credits exact integer coins
    const whBody = { orderId, event: 'payment.succeeded' };
    const sig = signWebhookPayload(JSON.stringify(whBody));
    const goodWh = await request(app)
      .post('/api/v1/wallet/webhook')
      .set('x-vtop-signature', sig)
      .send(whBody);
    expect(goodWh.status).toBe(200);

    // Duplicate webhook must NOT double-credit
    const dupWh = await request(app)
      .post('/api/v1/wallet/webhook')
      .set('x-vtop-signature', sig)
      .send(whBody);
    expect(dupWh.body.alreadyProcessed).toBe(true);

    const walletAfter = await request(app).get('/api/v1/wallet').set('Authorization', `Bearer ${userBToken}`);
    expect(walletAfter.body.coinBalance).toBe(pack.coins + pack.bonusCoins);

    // Create two live rooms (Admin & User A)
    const roomA = await request(app)
      .post('/api/v1/live')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'LIVE Giao lưu tối nay', category: 'Trò chuyện' });
    expect(roomA.status).toBe(201);

    const roomB = await request(app)
      .post('/api/v1/live')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'LIVE Âm nhạc VTOP', category: 'Âm nhạc' });
    expect(roomB.status).toBe(201);

    // Invite & Accept PK Battle
    const invite = await request(app)
      .post('/api/v1/pk/invite')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ roomAId: roomA.body.room.id, roomBId: roomB.body.room.id, mode: '1v1', durationSec: 120 });
    expect(invite.status).toBe(201);
    const pkId = invite.body.pk.id;

    const acceptPk = await request(app)
      .post(`/api/v1/pk/${pkId}/accept`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(acceptPk.status).toBe(200);

    // Wait for test-mode lifecycle PREPARING -> COUNTDOWN -> RUNNING (~200ms)
    await new Promise((r) => setTimeout(r, 300));
    const pkRunning = await request(app).get(`/api/v1/pk/${pkId}`);
    expect(pkRunning.body.pk.state).toBe('RUNNING');

    // User B sends 2x Kim Cương (99 coin each, 100 PK score each) to User A in roomA
    const catalog = await request(app).get('/api/v1/gifts/catalog');
    const diamond = catalog.body.gifts.find((g: any) => g.code === 'diamond');

    const sendGift = await request(app)
      .post('/api/v1/gifts/send')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        idempotencyKey: 'gift-idem-0001',
        giftId: diamond.id,
        recipientId: userAId,
        roomId: roomA.body.room.id,
        quantity: 2,
      });
    expect(sendGift.status).toBe(201);
    expect(sendGift.body.totalCoins).toBe(198);
    expect(sendGift.body.coinBalance).toBe(pack.coins + pack.bonusCoins - 198);

    // Duplicate gift idempotencyKey MUST NOT double-deduct or double-score
    const dupGift = await request(app)
      .post('/api/v1/gifts/send')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        idempotencyKey: 'gift-idem-0001',
        giftId: diamond.id,
        recipientId: userAId,
        roomId: roomA.body.room.id,
        quantity: 2,
      });
    expect(dupGift.status).toBe(200);
    expect(dupGift.body.duplicated).toBe(true);
    expect(dupGift.body.coinBalance).toBe(pack.coins + pack.bonusCoins - 198);

    // Verify PK score is exactly 200 for Team A
    const pkScored = await request(app).get(`/api/v1/pk/${pkId}`);
    expect(pkScored.body.pk.teamA.score).toBe(200);
    expect(pkScored.body.pk.teamB.score).toBe(0);

    // Finish PK -> Team A wins
    const finishPk = await request(app)
      .post(`/api/v1/pk/${pkId}/finish`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(finishPk.body.pk.state).toBe('COMPLETED');
    expect(finishPk.body.pk.winnerTeam).toBe('A');
  });

  it('7. Vietnamese Search, Community, Moderation & Admin RBAC', async () => {
    // Diacritic-insensitive search: "nguyen van an" finds "Nguyễn Văn An"
    const search = await request(app).get('/api/v1/search?q=nguyen%20van%20an');
    expect(search.status).toBe(200);
    expect(search.body.users.some((u: any) => u.id === userAId)).toBe(true);

    // Regular user cannot access admin dashboard (403)
    const forbid = await request(app).get('/api/v1/admin/dashboard').set('Authorization', `Bearer ${userAToken}`);
    expect(forbid.status).toBe(403);

    // Admin can access dashboard & audit logs (200)
    const dash = await request(app).get('/api/v1/admin/dashboard').set('Authorization', `Bearer ${adminToken}`);
    expect(dash.status).toBe(200);
    expect(dash.body.stats.totalUsers).toBeGreaterThanOrEqual(5);

    const logs = await request(app).get('/api/v1/admin/audit-logs').set('Authorization', `Bearer ${adminToken}`);
    expect(logs.status).toBe(200);
    expect(logs.body.logs.length).toBeGreaterThan(0);
  });

  it('8. TikTok-style Multi-Guest Co-Host invite/accept & In-Room Multi-PK Battle', async () => {
    const hostRoom = await request(app)
      .post('/api/v1/live')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'Multi-Guest LIVE & In-Room PK', category: 'Trò chuyện' });
    expect(hostRoom.status).toBe(201);
    const roomId = hostRoom.body.room.id;

    // Host invites User B up to stage, User B accepts
    const inv = await request(app)
      .post(`/api/v1/live/${roomId}/cohost/invite`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ targetUserId: userBId });
    expect(inv.status).toBe(200);

    const acc = await request(app)
      .post(`/api/v1/live/${roomId}/cohost/accept`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({});
    expect(acc.status).toBe(200);
    expect(acc.body.coHosts.some((c: any) => c.id === userBId)).toBe(true);

    // Host starts an In-Room PK directly against Co-Host User B
    const inRoomPk = await request(app)
      .post('/api/v1/pk/in-room')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ roomId, opponentUserId: userBId, mode: 'team', durationSec: 60 });
    expect(inRoomPk.status).toBe(201);
    expect(inRoomPk.body.pk.teamA.host.id).toBe(userAId);
    expect(inRoomPk.body.pk.teamB.host.id).toBe(userBId);
  });
});
