import { expect, test } from '@playwright/test';

test('an athlete with no team commitments can preview and approve only the extra field sessions', async ({ page }, info) => {
  const week = info.project.name === 'phone' ? '2031-03-03' : '2030-03-04';
  await page.goto('/');
  await page.getByRole('button', { name: 'Full Road to Pro plan', exact: true }).click();
  // The demo intentionally persists the last athlete's profile between page loads.
  await page.getByRole('button', {name:'Restore defaults'}).click();
  await page.getByLabel('Double sessions').selectOption('auto');
  await page.getByLabel('First Monday').fill(week);
  await page.getByRole('combobox', { name: 'Program length' }).selectOption('4');
  await page.getByRole('combobox', { name: 'Typical match day' }).selectOption('none');
  await page.getByRole('checkbox', { name: 'Tue', exact: true }).uncheck();
  await page.getByRole('checkbox', { name: 'Thu', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Generate 4-week program' }).click();

  const weeks = page.locator('.program-week');
  await expect(weeks).toHaveCount(4);
  await expect(weeks.first().locator('.program-workout')).toHaveCount(8);
  await expect(weeks.first().locator('.program-workout').filter({ hasText: 'Solo technical practice' })).toContainText(/Tue 1:00 PM · 30 min/i);
  await expect(weeks.first().locator('.program-workout').filter({ hasText: 'Solo field conditioning' })).toContainText(/Sat 1:00 PM · 40 min/i);
  await expect(weeks.first().locator('.program-workout-head > span')).toHaveText([
    /^Mon 4:00 AM/, /^Mon 1:00 PM/, /^Tue 4:00 AM/, /^Tue 1:00 PM/,
    /^Wed 1:00 PM/, /^Thu 4:00 AM/, /^Fri 1:00 PM/, /^Sat 1:00 PM/,
  ]);
  await expect(weeks.last()).toContainText('Deload week');

  await page.getByRole('button', { name: 'Select solo additions only' }).click();
  await page.getByRole('button', { name: 'Approve and save 6 sessions' }).click();
  await expect(page.getByRole('heading', { name: 'Training calendar' })).toBeVisible();
  await expect(page.locator('.event')).toHaveCount(2);
  await expect(page.locator('.event').filter({ hasText: 'Solo technical practice' })).toHaveCount(1);
  await expect(page.locator('.event').filter({ hasText: 'Solo field conditioning' })).toHaveCount(1);
});

test('choose Monday, Tuesday and Thursday as double days', async ({page}, info) => {
  await page.goto('/');
  await page.getByRole('button', {name:'Full Road to Pro plan',exact:true}).click();
  await page.getByLabel('First Monday').fill(info.project.name === 'phone' ? '2034-03-06' : '2033-03-07');
  await page.getByLabel('Program length').selectOption('4');
  await page.getByLabel('Typical match day').selectOption('none');
  for (const day of ['Tue','Thu']) await page.getByRole('checkbox',{name:day,exact:true}).uncheck();
  await page.getByLabel('Double sessions').selectOption('pick');
  for (const day of ['Monday','Tuesday','Thursday']) await page.getByLabel(day + ' double day').check();
  await page.getByRole('button',{name:'Generate 4-week program'}).click();
  const slots = page.locator('.program-week').first().locator('.program-workout-head > span');
  for (const day of ['Mon','Tue','Thu']) await expect(slots.filter({hasText:new RegExp('^'+day+' ')})).toHaveCount(2);
  await page.getByRole('button',{name:/Approve and save/}).click();
  await expect(page.getByRole('heading',{name:'Training calendar',exact:true})).toBeVisible();
});
