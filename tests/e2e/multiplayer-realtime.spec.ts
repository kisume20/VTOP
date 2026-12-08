import { test, expect, chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';

async function loginAs(page: Page, identifier: string, password: string) {
  await page.goto('/auth');
  await page.getByRole('button', { name: 'Số điện thoại / Email / VTOP ID' }).click();
  await page.getByPlaceholder('Ví dụ: minhanh_live').fill(identifier);
  await page.getByPlaceholder('Nhập mật khẩu').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL('/');
}

function attachErrorCollectors(page: Page, label: string, consoleErrors: string[], api5xx: string[]) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Ignore benign browser autoplay/media noise if any
      if (!text.includes('NotAllowedError')) {
        consoleErrors.push(`[${label}] ${text}`);
      }
    }
  });
  page.on('pageerror', (err) => consoleErrors.push(`[${label}] pageerror: ${err.message}`));
  page.on('response', (res) => {
    if (res.url().includes('/api/v1/') && res.status() >= 500) {
      api5xx.push(`[${label}] ${res.status()} ${res.url()}`);
    }
  });
}

test.describe('VTOP Multi-Player Crawler & Real WebRTC Voice / LIVE Stream Interaction', () => {
  test.setTimeout(120_000);

  test('2 players connect via real WebRTC Voice Lounge audio, LIVE stream, Feed & Messenger realtime', async () => {
    const browser: Browser = await chromium.launch({
      headless: true,
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
      ],
    });

    const contextA: BrowserContext = await browser.newContext({
      baseURL: 'http://localhost:4000',
      viewport: { width: 1280, height: 800 },
      permissions: ['microphone', 'camera'],
    });
    const contextB: BrowserContext = await browser.newContext({
      baseURL: 'http://localhost:4000',
      viewport: { width: 1280, height: 800 },
      permissions: ['microphone', 'camera'],
    });

    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    const consoleErrors: string[] = [];
    const api5xx: string[] = [];
    attachErrorCollectors(pageA, 'PlayerA', consoleErrors, api5xx);
    attachErrorCollectors(pageB, 'PlayerB', consoleErrors, api5xx);

    try {
      // ── 1. Both players authenticate simultaneously ──────────────────
      await Promise.all([
        loginAs(pageA, 'vtop_admin', 'Admin@Vtop2026!'),
        loginAs(pageB, 'minhanh_live', 'Creator@Vtop2026!'),
      ]);

      // ── 2. Realtime Feed Post sync between Player A & Player B ───────
      const uniquePost = `Multiplayer Crawl Test ${Date.now()} #VTOPMulti`;
      await pageA.getByTestId('open-post-composer').click();
      await pageA.getByPlaceholder('Bạn đang nghĩ gì? Dùng #hashtag hoặc @username...').fill(uniquePost);
      await pageA.getByRole('button', { name: 'Đăng bài' }).click();
      await expect(pageA.getByText(uniquePost)).toBeVisible({ timeout: 10_000 });
      // Player B sees the new post realtime via Socket.IO without reloading!
      await expect(pageB.getByText(uniquePost)).toBeVisible({ timeout: 10_000 });

      // ── 3. Community 24/7 Voice Lounge — Real WebRTC P2P Audio Mesh ──
      await Promise.all([pageA.goto('/community'), pageB.goto('/community')]);
      await Promise.all([
        expect(pageA.getByTestId('voice-lounge-lounge-chill')).toBeVisible({ timeout: 10_000 }),
        expect(pageB.getByTestId('voice-lounge-lounge-chill')).toBeVisible({ timeout: 10_000 }),
      ]);

      const loungeA = pageA.getByTestId('voice-lounge-lounge-chill');
      const loungeB = pageB.getByTestId('voice-lounge-lounge-chill');

      // Ensure clean starting state if already joined
      if (await loungeA.getByRole('button', { name: 'Rời phòng thoại' }).isVisible().catch(() => false)) {
        await loungeA.getByRole('button', { name: 'Rời phòng thoại' }).click();
        await pageA.waitForTimeout(400);
      }
      if (await loungeB.getByRole('button', { name: 'Rời phòng thoại' }).isVisible().catch(() => false)) {
        await loungeB.getByRole('button', { name: 'Rời phòng thoại' }).click();
        await pageB.waitForTimeout(400);
      }

      // Player A joins Voice Lounge first
      await loungeA.getByRole('button', { name: /Vào phòng thoại/ }).click();
      await expect(loungeA.getByTestId('voice-waiting-badge')).toBeVisible({ timeout: 10_000 });

      // Player B joins the same Voice Lounge -> triggers real WebRTC offer/answer/ICE
      await loungeB.getByRole('button', { name: /Vào phòng thoại/ }).click();

      // Verify BOTH players reach WebRTC connected state!
      await expect(loungeA.getByTestId('voice-connected-badge')).toBeVisible({ timeout: 15_000 });
      await expect(loungeB.getByTestId('voice-connected-badge')).toBeVisible({ timeout: 15_000 });

      // Verify actual remote <audio> stream with live audio track exists on both sides
      const audioCheckA = await pageA.evaluate(() => {
        const audios = Array.from(document.querySelectorAll('audio[data-vtop-voice-peer]')) as HTMLAudioElement[];
        return audios.map((a) => {
          const stream = a.srcObject as MediaStream | null;
          return {
            peer: a.dataset.vtopVoicePeer,
            hasStream: Boolean(stream),
            liveAudioTracks: stream ? stream.getAudioTracks().filter((t) => t.readyState === 'live').length : 0,
          };
        });
      });
      const audioCheckB = await pageB.evaluate(() => {
        const audios = Array.from(document.querySelectorAll('audio[data-vtop-voice-peer]')) as HTMLAudioElement[];
        return audios.map((a) => {
          const stream = a.srcObject as MediaStream | null;
          return {
            peer: a.dataset.vtopVoicePeer,
            hasStream: Boolean(stream),
            liveAudioTracks: stream ? stream.getAudioTracks().filter((t) => t.readyState === 'live').length : 0,
          };
        });
      });

      expect(audioCheckA.length).toBeGreaterThanOrEqual(1);
      expect(audioCheckA[0].liveAudioTracks).toBeGreaterThanOrEqual(1);
      expect(audioCheckB.length).toBeGreaterThanOrEqual(1);
      expect(audioCheckB[0].liveAudioTracks).toBeGreaterThanOrEqual(1);

      // Test Mute / Unmute Mic interaction
      await loungeA.getByTestId('voice-mute-btn').click();
      await expect(loungeA.getByTestId('voice-mute-btn')).toContainText('Bật mic');
      await loungeA.getByTestId('voice-mute-btn').click();
      await expect(loungeA.getByTestId('voice-mute-btn')).toContainText('Tắt mic');

      // Both players leave Voice Lounge cleanly
      await loungeB.getByRole('button', { name: 'Rời phòng thoại' }).click();
      await loungeA.getByRole('button', { name: 'Rời phòng thoại' }).click();
      await expect(loungeA.getByRole('button', { name: /Vào phòng thoại/ })).toBeVisible({ timeout: 8_000 });

      // ── 4. LIVE Room Multi-Player Stream & Realtime Interactions ─────
      await Promise.all([pageA.goto('/live'), pageB.goto('/live')]);
      const liveTitle = `LIVE Song Ca WebRTC ${Date.now()}`;

      // Player A starts LIVE
      await pageA.getByTestId('go-live-btn').click();
      await pageA.getByPlaceholder(/Giao lưu âm nhạc/).fill(liveTitle);
      await pageA.getByRole('button', { name: 'Bắt đầu LIVE ngay' }).click();
      await expect(pageA).toHaveURL(/\/live\/.+/, { timeout: 10_000 });

      // Player B sees the LIVE room appear realtime on /live and enters it
      await expect(pageB.getByText(liveTitle)).toBeVisible({ timeout: 10_000 });
      await pageB.getByText(liveTitle).click();
      await expect(pageB).toHaveURL(/\/live\/.+/, { timeout: 10_000 });

      // Player B sends a LIVE chat message -> Player A sees it realtime!
      const liveMsg = `Xin chào phòng LIVE từ Minh Anh ${Date.now()}`;
      await pageB.getByPlaceholder('Bình luận trực tiếp...').fill(liveMsg);
      await pageB.getByLabel('Gửi bình luận LIVE').click();
      await expect(pageA.getByText(liveMsg)).toBeVisible({ timeout: 10_000 });

      // Player A ends LIVE room cleanly
      await pageA.getByRole('button', { name: 'Kết thúc' }).click();
      await expect(pageA).toHaveURL('/live', { timeout: 10_000 });

      // ── 5. Assert zero console errors & zero 5xx API errors ──────────
      expect(api5xx, 'Zero 5xx API errors across both players').toEqual([]);
      expect(consoleErrors, 'Zero console/runtime errors across both players').toEqual([]);
    } finally {
      await contextA.close();
      await contextB.close();
      await browser.close();
    }
  });
});
