import { v4 as uuid } from 'uuid';
import { getDb, runMigrations } from './index.js';
import { hashPassword } from '../utils/crypto.js';
import { normalizeVietnamese } from '../utils/vnNormalize.js';
import { log } from '../utils/logger.js';

export async function seedDatabase(db = getDb()): Promise<void> {
  runMigrations(db);

  // 1. Seed Gift Catalog (Real VTOP Gifts)
  const gifts = [
    { code: 'rose', name: 'Hoa hồng', icon: '🌹', price: 1, pk: 1, cat: 'Phổ biến', rarity: 'common', anim: 'float', dur: 1800, prio: 10 },
    { code: 'heart', name: 'Trái tim', icon: '💖', price: 5, pk: 5, cat: 'Phổ biến', rarity: 'common', anim: 'float', dur: 1800, prio: 20 },
    { code: 'teddy', name: 'Gấu bông', icon: '🧸', price: 25, pk: 25, cat: 'Dễ thương', rarity: 'common', anim: 'burst', dur: 2200, prio: 30 },
    { code: 'diamond', name: 'Kim cương', icon: '💎', price: 99, pk: 100, cat: 'Sang trọng', rarity: 'rare', anim: 'burst', dur: 2500, prio: 40 },
    { code: 'crown', name: 'Vương miện', icon: '👑', price: 299, pk: 300, cat: 'Sang trọng', rarity: 'rare', anim: 'banner', dur: 2800, prio: 50 },
    { code: 'fireworks', name: 'Pháo hoa', icon: '🎆', price: 500, pk: 520, cat: 'Sự kiện', rarity: 'epic', anim: 'banner', dur: 3000, prio: 60 },
    { code: 'supercar', name: 'Xe sang', icon: '🏎️', price: 1500, pk: 1600, cat: 'Siêu cấp', rarity: 'epic', anim: 'fullscreen', dur: 3600, prio: 70 },
    { code: 'yacht', name: 'Du thuyền', icon: '🛥️', price: 3000, pk: 3200, cat: 'Siêu cấp', rarity: 'legendary', anim: 'fullscreen', dur: 4000, prio: 80 },
    { code: 'dragon', name: 'Rồng thần', icon: '🐉', price: 9999, pk: 10500, cat: 'Giới hạn', rarity: 'legendary', anim: 'fullscreen', dur: 4500, prio: 90 },
    { code: 'lotus_season', name: 'Hoa sen mùa lễ', icon: '🪷', price: 199, pk: 220, cat: 'Theo mùa', rarity: 'seasonal', anim: 'banner', dur: 2800, prio: 55 },
  ];

  const insertGift = db.prepare(`
    INSERT OR IGNORE INTO gifts (id, code, name, icon, coin_price, pk_score, category, rarity, animation_type, animation_duration_ms, display_priority)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const g of gifts) {
    insertGift.run(uuid(), g.code, g.name, g.icon, g.price, g.pk, g.cat, g.rarity, g.anim, g.dur, g.prio);
  }

  // 2. Seed Coin Packages (VND integer pricing)
  const packages = [
    { code: 'pack_70', name: 'Gói Khởi Đầu', coins: 70, bonus: 0, priceVnd: 20000, badge: null },
    { code: 'pack_350', name: 'Gói Phổ Biến', coins: 350, bonus: 20, priceVnd: 99000, badge: 'Phổ biến' },
    { code: 'pack_1000', name: 'Gói Tiêu Chuẩn', coins: 1000, bonus: 80, priceVnd: 279000, badge: '+8% thưởng' },
    { code: 'pack_3500', name: 'Gói Nổi Bật', coins: 3500, bonus: 350, priceVnd: 949000, badge: 'Tiết kiệm' },
    { code: 'pack_10000', name: 'Gói VIP', coins: 10000, bonus: 1200, priceVnd: 2650000, badge: 'VIP' },
  ];
  const insertPack = db.prepare(`
    INSERT OR IGNORE INTO coin_packages (id, code, name, coins, bonus_coins, price_vnd, badge)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const p of packages) {
    insertPack.run(uuid(), p.code, p.name, p.coins, p.bonus, p.priceVnd, p.badge);
  }

  // 3. Seed Feature Flags & System Config
  const flags = [
    ['live_streaming', 1, 'Cho phép phát trực tiếp LIVE'],
    ['pk_battle', 1, 'Cho phép đấu PK giữa các streamer'],
    ['reels', 1, 'Cho phép xem và đăng Reels'],
    ['stories', 1, 'Cho phép đăng Story 24 giờ'],
    ['real_payouts', 0, 'Kích hoạt rút tiền thật (chỉ bật khi hoàn tất KYC & pháp lý)'],
    ['registration', 1, 'Cho phép đăng ký tài khoản mới'],
  ] as const;
  const insertFlag = db.prepare(`
    INSERT OR IGNORE INTO feature_flags (key, enabled, description) VALUES (?, ?, ?)
  `);
  for (const [k, en, desc] of flags) {
    insertFlag.run(k, en, desc);
  }

  const configs = [
    ['platform_name', 'VTOP'],
    ['max_post_length', '5000'],
    ['pk_default_duration_sec', '180'],
    ['min_age_live_gift', '18'],
  ] as const;
  const insertCfg = db.prepare(`INSERT OR IGNORE INTO system_config (key, value) VALUES (?, ?)`);
  for (const [k, v] of configs) {
    insertCfg.run(k, v);
  }

  const defaultBannedWords = ['lừa đảo coin', 'hack coin', 'cá độ pk'];
  const insertWord = db.prepare(`INSERT OR IGNORE INTO banned_words (id, word, severity) VALUES (?, ?, 'high')`);
  for (const w of defaultBannedWords) {
    insertWord.run(uuid(), w);
  }

  // 4. Seed initial platform accounts (only if users table is empty)
  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (userCount === 0) {
    const adminPass = await hashPassword('Admin@Vtop2026!');
    const creatorPass = await hashPassword('Creator@Vtop2026!');
    const adminId = uuid();
    const creatorAId = uuid();
    const creatorBId = uuid();

    const insertUser = db.prepare(`
      INSERT INTO users (id, username, email, password_hash, display_name, display_name_norm, bio, role, verified, email_verified, coin_balance, user_level, creator_level)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `);

    insertUser.run(
      adminId,
      'vtop_admin',
      'admin@vtop.vn',
      adminPass,
      'Quản trị VTOP',
      normalizeVietnamese('Quản trị VTOP'),
      'Tài khoản quản trị hệ thống VTOP',
      'super_admin',
      1,
      50000,
      10,
      5,
    );
    insertUser.run(
      creatorAId,
      'minhanh_live',
      'minhanh@vtop.vn',
      creatorPass,
      'Minh Anh',
      normalizeVietnamese('Minh Anh'),
      'Nhà sáng tạo nội dung & ca hát trực tiếp mỗi tối trên VTOP.',
      'creator',
      1,
      5000,
      5,
      4,
    );
    insertUser.run(
      creatorBId,
      'quocbao_vtop',
      'quocbao@vtop.vn',
      creatorPass,
      'Quốc Bảo',
      normalizeVietnamese('Quốc Bảo'),
      'Streamer giao lưu, giải trí và đấu PK thân thiện trên VTOP.',
      'creator',
      1,
      5000,
      4,
      3,
    );

    // Record initial ledger entries so balances strictly match the immutable ledger
    const insertLedger = db.prepare(`
      INSERT INTO wallet_ledger (id, user_id, type, amount_coins, balance_after, status, description)
      VALUES (?, ?, 'admin_adjustment', ?, ?, 'completed', 'Khởi tạo số dư tài khoản hệ thống')
    `);
    insertLedger.run(uuid(), adminId, 50000, 50000);
    insertLedger.run(uuid(), creatorAId, 5000, 5000);
    insertLedger.run(uuid(), creatorBId, 5000, 5000);

    // Seed initial friendships & welcome post
    db.prepare(`INSERT INTO friendships (id, requester_id, addressee_id, status) VALUES (?, ?, ?, 'accepted')`).run(
      uuid(),
      creatorAId,
      creatorBId,
    );
    db.prepare(`INSERT INTO follows (follower_id, following_id) VALUES (?, ?)`).run(creatorAId, creatorBId);
    db.prepare(`INSERT INTO follows (follower_id, following_id) VALUES (?, ?)`).run(creatorBId, creatorAId);

    const welcomePostId = uuid();
    db.prepare(`
      INSERT INTO posts (id, author_id, content, content_norm, privacy, hashtags_json)
      VALUES (?, ?, ?, ?, 'public', ?)
    `).run(
      welcomePostId,
      adminId,
      'Chào mừng bạn đến với VTOP — Mạng xã hội giải trí trực tiếp thế hệ mới! Kết nối bạn bè, xem Reels, giao lưu LIVE và cổ vũ các trận PK sôi động. #VTOP #CongDongVTOP',
      normalizeVietnamese('Chào mừng bạn đến với VTOP — Mạng xã hội giải trí trực tiếp thế hệ mới! Kết nối bạn bè, xem Reels, giao lưu LIVE và cổ vũ các trận PK sôi động. #VTOP #CongDongVTOP'),
      JSON.stringify(['vtop', 'congdongvtop']),
    );

    // Seed a real group, page, and event
    const groupId = uuid();
    db.prepare(`
      INSERT INTO groups (id, name, name_norm, description, privacy, rules_json, created_by)
      VALUES (?, ?, ?, ?, 'public', ?, ?)
    `).run(
      groupId,
      'Cộng đồng Nhà sáng tạo VTOP',
      normalizeVietnamese('Cộng đồng Nhà sáng tạo VTOP'),
      'Nơi chia sẻ kinh nghiệm livestream, quay Reels và kết nối các nhà sáng tạo Việt Nam.',
      JSON.stringify(['Tôn trọng lẫn nhau', 'Không spam hoặc quảng cáo trái phép', 'Chia sẻ nội dung tích cực']),
      adminId,
    );
    db.prepare(`INSERT INTO group_members (group_id, user_id, role, status) VALUES (?, ?, 'admin', 'approved')`).run(
      groupId,
      adminId,
    );
    db.prepare(`INSERT INTO group_members (group_id, user_id, role, status) VALUES (?, ?, 'member', 'approved')`).run(
      groupId,
      creatorAId,
    );

    const pageId = uuid();
    db.prepare(`
      INSERT INTO pages (id, name, name_norm, category, description, owner_id)
      VALUES (?, ?, ?, 'Giải trí', 'Trang chính thức cập nhật tính năng và sự kiện cộng đồng VTOP.', ?)
    `).run(pageId, 'VTOP Official', normalizeVietnamese('VTOP Official'), adminId);
    db.prepare(`INSERT INTO page_followers (page_id, user_id) VALUES (?, ?)`).run(pageId, creatorAId);

    const eventId = uuid();
    db.prepare(`
      INSERT INTO events (id, title, title_norm, description, location, is_live_event, starts_at, host_id)
      VALUES (?, ?, ?, ?, 'Trực tuyến trên VTOP LIVE', 1, datetime('now', '+2 days'), ?)
    `).run(
      eventId,
      'Đêm nhạc giao lưu VTOP LIVE',
      normalizeVietnamese('Đêm nhạc giao lưu VTOP LIVE'),
      'Cùng các ca sĩ và nhà sáng tạo VTOP giao lưu âm nhạc trực tiếp cuối tuần.',
      creatorAId,
    );
    db.prepare(`INSERT INTO event_rsvps (event_id, user_id, status) VALUES (?, ?, 'going')`).run(eventId, creatorAId);
  }

  // 5. Enrich visual media on welcome post & ensure rich showcase posts + active stories exist
  const adminRow = db.prepare("SELECT id FROM users WHERE username = 'vtop_admin' LIMIT 1").get() as { id: string } | undefined;
  const minhAnhRow = db.prepare("SELECT id FROM users WHERE username = 'minhanh_live' LIMIT 1").get() as { id: string } | undefined;
  const quocBaoRow = db.prepare("SELECT id FROM users WHERE username = 'quocbao_vtop' LIMIT 1").get() as { id: string } | undefined;

  if (adminRow && minhAnhRow && quocBaoRow) {
    // Attach welcome banner artwork to welcome post if it has no media yet
    db.prepare(`
      UPDATE posts
      SET media_json = ?
      WHERE author_id = ? AND media_json = '[]' AND content LIKE 'Chào mừng bạn đến với VTOP%'
    `).run(
      JSON.stringify([{ id: 'banner-welcome', type: 'image', url: '/media/vtop-welcome-banner.svg' }]),
      adminRow.id,
    );

    const postCount = (db.prepare('SELECT COUNT(*) as c FROM posts WHERE is_deleted = 0').get() as { c: number }).c;
    if (postCount <= 1) {
      const pMusicId = uuid();
      db.prepare(`
        INSERT INTO posts (id, author_id, content, content_norm, privacy, feeling, location, media_json, hashtags_json, created_at)
        VALUES (?, ?, ?, ?, 'public', 'hào hứng 🎵', 'Hà Nội', ?, ?, datetime('now', '-12 minutes'))
      `).run(
        pMusicId,
        minhAnhRow.id,
        'Tối nay 20:00 mình và @quocbao_vtop sẽ mở phòng LIVE giao lưu Acoustic & đấu PK thân thiện 1v1! Cả nhà muốn nghe bài gì bình luận bên dưới nhé 💙 #VTOPLIVE #Acoustic #PKBattle',
        normalizeVietnamese('Tối nay 20:00 mình và @quocbao_vtop sẽ mở phòng LIVE giao lưu Acoustic & đấu PK thân thiện 1v1! Cả nhà muốn nghe bài gì bình luận bên dưới nhé #VTOPLIVE #Acoustic #PKBattle'),
        JSON.stringify([{ id: 'media-music-night', type: 'image', url: '/media/live-music-night.svg' }]),
        JSON.stringify(['vtoplive', 'acoustic', 'pkbattle']),
      );

      const pPollId = uuid();
      db.prepare(`
        INSERT INTO posts (id, author_id, content, content_norm, privacy, hashtags_json, created_at)
        VALUES (?, ?, ?, ?, 'public', ?, datetime('now', '-35 minutes'))
      `).run(
        pPollId,
        quocBaoRow.id,
        'Cuối tuần này anh em muốn mình tổ chức phiên LIVE chủ đề gì trên VTOP? Bình chọn nhanh bên dưới nhé! #CongDongVTOP #Livestream',
        normalizeVietnamese('Cuối tuần này anh em muốn mình tổ chức phiên LIVE chủ đề gì trên VTOP? Bình chọn nhanh bên dưới nhé! #CongDongVTOP #Livestream'),
        JSON.stringify(['congdongvtop', 'livestream']),
      );
      db.prepare('INSERT INTO post_polls (post_id, question) VALUES (?, ?)').run(
        pPollId,
        'Chủ đề LIVE cuối tuần bạn thích nhất?',
      );
      ['Đấu PK 1v1 kịch tính', 'Giao lưu âm nhạc Acoustic', 'Talkshow hỏi đáp cùng fan'].forEach((opt, idx) => {
        db.prepare('INSERT INTO poll_options (id, post_id, option_text, position) VALUES (?, ?, ?, ?)').run(
          uuid(),
          pPollId,
          opt,
          idx,
        );
      });

      // Seed a couple authentic reactions & comment so feed feels alive
      db.prepare("INSERT OR IGNORE INTO post_reactions (post_id, user_id, reaction_type) VALUES (?, ?, 'love')").run(pMusicId, quocBaoRow.id);
      db.prepare("INSERT OR IGNORE INTO post_reactions (post_id, user_id, reaction_type) VALUES (?, ?, 'like')").run(pMusicId, adminRow.id);
      db.prepare('INSERT INTO comments (id, post_id, author_id, content) VALUES (?, ?, ?, ?)').run(
        uuid(),
        pMusicId,
        quocBaoRow.id,
        'Hẹn gặp cả nhà lúc 20:00 nhé, trận PK tối nay chắc chắn cực cháy! 🔥',
      );
    }

    const activeStoryCount = (
      db.prepare("SELECT COUNT(*) as c FROM stories WHERE expires_at > datetime('now')").get() as { c: number }
    ).c;
    if (activeStoryCount === 0) {
      db.prepare(`
        INSERT INTO stories (id, author_id, media_type, media_url, caption, text_overlay, expires_at)
        VALUES (?, ?, 'image', '/media/story-music.svg', 'Hẹn gặp cả nhà 20h tối nay trên VTOP LIVE!', '🎤 LIVE 20:00', datetime('now', '+24 hours'))
      `).run(uuid(), minhAnhRow.id);
      db.prepare(`
        INSERT INTO stories (id, author_id, media_type, media_url, caption, text_overlay, expires_at)
        VALUES (?, ?, 'image', '/media/story-pk.svg', 'Sẵn sàng đấu PK giao hữu 1v1!', '⚔️ PK 1v1', datetime('now', '+24 hours'))
      `).run(uuid(), quocBaoRow.id);
    }
  }

  log('info', 'Database seeded successfully');
}

// Allow direct CLI execution
const isDirect = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');
if (isDirect) {
  seedDatabase().catch((err) => {
    log('error', 'Seed failed', { error: (err as Error).message });
    process.exit(1);
  });
}
