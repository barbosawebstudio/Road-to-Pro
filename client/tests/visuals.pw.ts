import { expect, test } from '@playwright/test';

test('visual dashboard, local images and functional shortcuts fit the viewport', async ({ page }) => {
  const external: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.resourceType() === 'image' && !request.url().startsWith('http://127.0.0.1:')) external.push(request.url()); });
  await page.goto('/');
  await expect(page.getByRole('heading', {name:'Training calendar'})).toBeVisible();
  await expect(page.getByRole('region', {name:'Athlete welcome'})).toBeVisible();
  await expect(page.getByRole('region', {name:'Weekly performance overview'})).toBeVisible();
  await expect(page.getByLabel('Weekly completion progress')).toBeVisible();
  for (const [selector, minimum] of [['.shell .nav',14],['.metric>small',14],['.day-head',15],['.rtp-hero-content p',16],['.rtp-insight p',15],['.rtp-focus-content>span',15]] as const) {
    const size = await page.locator(selector).first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
    expect(size, selector).toBeGreaterThanOrEqual(minimum);
  }
  expect(await page.locator('.shell .nav').first().evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  const photo = page.locator('.rtp-dashboard-hero img');
  await expect.poll(async () => photo.evaluate((img: HTMLImageElement) => img.complete)).toBe(true);
  const fallback = await page.request.get('/visuals/pitch.svg');
  expect(fallback.ok()).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', {name:'Build a training plan'}).click();
  await expect(page.getByRole('heading', {name:'Full Road to Pro plan'})).toBeVisible();
  await page.getByRole('button', {name:'Training calendar',exact:true}).click();
  await page.getByRole('button', {name:'Review readiness'}).click();
  await expect(page.getByRole('heading', {name:'Daily readiness'})).toBeVisible();
  await page.getByRole('button', {name:'Training calendar',exact:true}).click();
  await page.getByRole('button', {name:'Explore speed workouts'}).click();
  await expect(page.getByRole('heading', {name:'AI workout planner'})).toBeVisible();
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test('responsive sign-in showcase retains existing authentication controls', async ({ page }) => {
  const provider = 'https://visual-auth.invalid';
  await page.route('**/api/config', route => route.fulfill({json:{mode:'accounts',url:provider,publishableKey:'sb_publishable_fixture'}}));
  await page.route(provider+'/auth/v1/**', route => route.fulfill({json:{}}));
  await page.goto('/');
  await expect(page.getByRole('heading', {name:'Athlete sign-in'})).toBeVisible();
  await expect(page.locator('.rtp-auth-showcase')).toBeVisible();
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.getByLabel('Password',{exact:true})).toBeVisible();
  for (const [selector,minimum] of [['.auth-form .field-label',15],['.auth-form input[type=email]',16],['.auth-form .primary',15],['.auth-links button',15]] as const) {
    const size = await page.locator(selector).first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
    expect(size,selector).toBeGreaterThanOrEqual(minimum);
  }
  await expect(page.getByRole('button',{name:'Create an account'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Sign in with an email code'})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

 test('branded home screen icons and manifest are served correctly', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content','Road to Pro');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href','/apple-touch-icon.png');
  const manifest=await (await page.request.get('/site.webmanifest')).json();
  expect(manifest.short_name).toBe('Road to Pro');
  expect(manifest.start_url).toBe('./');
  for(const [file,size] of [['apple-touch-icon.png',180],['icon-192.png',192],['icon-512.png',512],['favicon-32.png',32]] as const){
    const res=await page.request.get('/'+file);expect(res.ok()).toBeTruthy();
    const bytes=await res.body();expect(bytes.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');expect(bytes.readUInt32BE(16)).toBe(size);expect(bytes.readUInt32BE(20)).toBe(size);
    const decoded=await page.evaluate(async file=>{const im=new Image();im.src='/'+file;await im.decode();return im.naturalWidth},file);expect(decoded).toBe(size);
  }
 });
