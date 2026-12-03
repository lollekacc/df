const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const output = process.env.CART_ARTIFACTS;
  if (output) fs.mkdirSync(output, { recursive: true });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
      await page.goto(`${process.env.CHECKOUT_BASE_URL || 'http://127.0.0.1:3000'}/varukorg.html`, { waitUntil: 'networkidle' });
      await page.locator('#cartDrawer .empty-cart-card').waitFor();
      assert(await page.locator('#cartCheckoutBtn').isDisabled());
      await page.evaluate(() => window.DealettCart.setCart([{
        cartItemId: 'studio-test', operator: 'Telenor', title: 'Obegränsat Plus',
        logo: 'images/telenor.svg', data: 'Obegränsad surf', price: 629,
        monthlyPrice: 629, persons: 1, phoneLines: 1, productType: 'mobile',
        rewards: { 'ICA Maxi': 4000 }, rewardTotal: 4000,
        features: ['Fria samtal och SMS', '5G ingår'],
      }]));
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('.cart-summary-card').waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.match(await page.locator('.cart-summary-main h3').innerText(), /Telenor/);
      assert.match(await page.locator('.cart-total-box strong').innerText(), /629/);
      assert(await page.locator('.cart-summary-logo img').evaluate(img => img.complete && img.naturalWidth > 0));
      await page.locator('.cart-gift-option').nth(1).click();
      assert(await page.locator('.cart-gift-option input').nth(1).isChecked());
      assert(await page.locator('.cart-drawer-panel').evaluate(el => el.scrollWidth <= el.clientWidth));
      await page.locator('.cart-checkout-drawer-content').evaluate(el => el.scrollTop = 0);
      if (output) await page.screenshot({ path: path.join(output, `cart-${width}.png`) });
      await page.locator('#cartCheckoutBtn').click();
      await page.locator('#contactEmail').waitFor({ state: 'visible' });
      assert(await page.locator('#cartOffersStep').isHidden());
      if (output) await page.screenshot({ path: path.join(output, `contact-${width}.png`) });
      await page.locator('#contactContinueBtn').click();
      assert((await page.locator('#contactMessage').innerText()).length > 0);
      await page.locator('#cartOffersBackBtn').click();
      await page.locator('[data-remove-cart-item]').click();
      await page.locator('.empty-cart-card').waitFor();
      assert(await page.locator('#cartCheckoutBtn').isDisabled());
      await page.locator('#closeCart').click();
      assert.equal(await page.locator('#cartDrawer').getAttribute('aria-hidden'), 'true');
      console.log(`${width}px: empty cart, item, price, logo, gift selection, checkout, validation, removal and close passed.`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
