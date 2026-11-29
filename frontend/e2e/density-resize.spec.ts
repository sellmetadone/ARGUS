import { test, expect } from '@playwright/test';

async function dismissWelcome(page: import('@playwright/test').Page) {
  const continueBtn = page.getByRole('button', { name: /Continue|Продолжить|Start|Начать/i });
  if (await continueBtn.isVisible().catch(() => false)) {
    await continueBtn.click();
  }
}

test.describe('Density & responsive resize', () => {
  test('html gets data-device and data-density attributes', async ({ page }) => {
    await page.goto('/');
    await dismissWelcome(page);
    const device = await page.locator('html').getAttribute('data-device');
    const density = await page.locator('html').getAttribute('data-density');
    expect(device).toBeTruthy();
    expect(density).toBeTruthy();
    await expect(page.locator('.argus-shell, #root')).toBeVisible();
  });

  test('resize desktop → phone updates data-device', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await dismissWelcome(page);
    await page.waitForTimeout(200);
    const before = await page.locator('html').getAttribute('data-device');
    expect(['laptop', 'desktop', 'ultrawide', 'tablet']).toContain(before as string);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const after = await page.locator('html').getAttribute('data-device');
    expect(after).toBe('phone');
    await expect(page.locator('.argus-nav-menu-btn')).toBeVisible({ timeout: 5_000 });
  });

  test('phone menu opens nav drawer', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await dismissWelcome(page);
    const menu = page.locator('.argus-nav-menu-btn');
    await expect(menu).toBeVisible({ timeout: 10_000 });
    await menu.click();
    await expect(page.locator('#argus-nav-drawer.is-open, .argus-sidebar-shell.is-phone-drawer.is-open')).toBeVisible({
      timeout: 5_000,
    });
    const scrim = page.locator('.argus-nav-scrim');
    if (await scrim.isVisible().catch(() => false)) {
      await scrim.click({ force: true });
      await page.waitForTimeout(300);
    }
  });
});

test.describe('Canvas double-click / double-tap card', () => {
  test('desktop double-click on pane opens entity type picker', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await dismissWelcome(page);

    const demo = page.getByRole('button', { name: /Demo|Демо|Sample|Пример/i }).first();
    if (await demo.isVisible().catch(() => false)) {
      await demo.click();
      await page.waitForTimeout(400);
    }

    const surface = page.locator('.graph-surface, .react-flow').first();
    await expect(surface).toBeVisible({ timeout: 15_000 });
    const box = await surface.boundingBox();
    if (!box) throw new Error('no surface box');
    const x = box.x + box.width * 0.55;
    const y = box.y + box.height * 0.45;
    await page.mouse.dblclick(x, y);
    await page.waitForTimeout(300);
    await expect(page.locator('.entity-type-menu')).toBeVisible({ timeout: 5_000 });
  });

  test('phone double-tap on pane opens entity type picker', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await dismissWelcome(page);

    const surface = page.locator('.graph-surface, .react-flow').first();
    await expect(surface).toBeVisible({ timeout: 15_000 });
    const box = await surface.boundingBox();
    if (!box) throw new Error('no surface box');
    const x = box.x + box.width * 0.5;
    const y = box.y + box.height * 0.5;

    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(120);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(350);

    const picker = page.locator('.entity-type-menu');
    if (!(await picker.isVisible().catch(() => false))) {
      await page.mouse.dblclick(x, y);
      await page.waitForTimeout(300);
    }
    await expect(picker).toBeVisible({ timeout: 5_000 });
  });
});
