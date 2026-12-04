import { test, expect } from '@playwright/test';

test('checkout shows the receipt', async ({ page }) => {
  await page.goto('/cart');
  await page.click('text=Pay');
  await page.waitForTimeout(3000);
  await expect(page.locator('.receipt')).toBeVisible();
});
