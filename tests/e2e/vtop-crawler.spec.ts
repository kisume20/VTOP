import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { name: 'mobile-360', width: 360, height: 800 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-430', width: 430, height: 932 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'desktop-1280', width: 1280, height: 800 },
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'desktop-2560', width: 2560, height: 1440 },
];

const ROUTES = [
  '/',
  '/friends',
  '/reels',
  '/live',
  '/messages',
  '/profile',
  '/search',
  '/notifications',
  '/wallet',
  '/creator',
  '/community',
  '/rankings',
  '/settings',
  '/admin',
];

test.describe('VTOP Strict Mobile UI Multi-Viewport Crawler & E2E Flows', () => {
  test('1. Strict Mobile UI Shell enforced across all 7 viewports (360px -> 2560px) with zero horizontal overflow', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('vtop-mobile-shell')).toBeVisible();

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(100);

      const metrics = await page.evaluate(() => {
        const shell = document.querySelector('[data-testid="vtop-mobile-shell"]') as HTMLElement;
        const rect = shell.getBoundingClientRect();
        const bodyFont = parseFloat(getComputedStyle(document.body).fontSize);
        const horizontalOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        return { shellWidth: rect.width, bodyFont, horizontalOverflow };
      });

      expect(metrics.horizontalOverflow, `No horizontal overflow at ${vp.name}`).toBe(false);
      expect(metrics.shellWidth, `Fluid full-width shell at ${vp.name}`).toBeGreaterThanOrEqual(vp.width - 20);
      expect(metrics.bodyFont, `Readable body font >= 15px at ${vp.name}`).toBeGreaterThanOrEqual(15);
    }

    expect(consoleErrors, 'Zero console/runtime errors').toEqual([]);
  });

  test('2. Full authenticated route crawler, post creation, wallet topup, live room, dark mode & admin panel', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const failedApiCalls: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));
    page.on('response', (res) => {
      if (res.url().includes('/api/v1/') && res.status() >= 500) {
        failedApiCalls.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.setViewportSize({ width: 390, height: 844 });

    // Login as seeded super_admin via TikTok-style method picker -> login form
    await page.goto('/auth');
    await page.getByRole('button', { name: 'Số điện thoại / Email / VTOP ID' }).click();
    await page.getByPlaceholder('Ví dụ: minhanh_live').fill('vtop_admin');
    await page.getByPlaceholder('Nhập mật khẩu').fill('Admin@Vtop2026!');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page).toHaveURL('/');

    // Create a real post via PostComposer
    await page.getByTestId('open-post-composer').click();
    const postText = `Kiểm thử tự động Playwright VTOP ${Date.now()} #VTOPQA`;
    await page.getByPlaceholder('Bạn đang nghĩ gì? Dùng #hashtag hoặc @username...').fill(postText);
    await page.getByRole('button', { name: 'Đăng bài' }).click();
    await expect(page.getByText(postText)).toBeVisible();

    // Crawl all 14 application routes and verify zero 5xx & zero overflow
    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(overflow, `No overflow on ${route}`).toBe(false);
    }

    // Wallet sandbox HMAC topup verification
    await page.goto('/wallet');
    const beforeBal = await page.getByTestId('wallet-balance').textContent();
    await page.getByRole('button', { name: /Gói Khởi Đầu|20\.000/ }).first().click();
    await page.waitForTimeout(500);
    const afterBal = await page.getByTestId('wallet-balance').textContent();
    expect(afterBal).not.toBe(beforeBal);

    // Go LIVE and verify real LiveRoomPage renders
    await page.goto('/live');
    await page.getByTestId('go-live-btn').click();
    await page.getByPlaceholder(/Giao lưu âm nhạc/).fill('Phòng LIVE kiểm thử E2E');
    await page.getByRole('button', { name: 'Bắt đầu LIVE ngay' }).click();
    await expect(page).toHaveURL(/\/live\/.+/);
    await page.getByPlaceholder('Bình luận trực tiếp...').fill('Xin chào VTOP LIVE!');
    await page.getByLabel('Gửi bình luận LIVE').click();
    await expect(page.getByText('Xin chào VTOP LIVE!')).toBeVisible();
    await page.getByRole('button', { name: 'Kết thúc' }).click();
    await expect(page).toHaveURL('/live');

    // Default theme is VTOP Emerald & Sage Paper Light Mode; toggle to Dark Mode in Settings
    await page.goto('/settings');
    const startsDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    expect(startsDark).toBe(false);
    await page.getByRole('switch', { name: /Chế độ (Sáng|Tối)/ }).click();
    const afterToggle = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    expect(afterToggle).toBe(true);

    // Admin Panel renders real stats
    await page.goto('/admin');
    await expect(page.getByText('VTOP Admin Panel')).toBeVisible();
    await expect(page.getByText('Tổng người dùng')).toBeVisible();

    expect(failedApiCalls, 'Zero 5xx API responses').toEqual([]);
    expect(consoleErrors, 'Zero console/runtime errors').toEqual([]);
  });
});
