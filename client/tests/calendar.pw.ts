import { expect, test } from '@playwright/test';

test('calendar, check-in, team preview and approvals work at this viewport', async ({ page }, info) => {
  const week = info.project.name === 'phone' ? '2030-01-14' : '2030-01-07';
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add session', exact: true })).toBeEnabled();
  await page.getByLabel('Jump to date').fill(week);
  await page.getByRole('button', { name: 'Add session', exact: true }).click();
  await page.getByLabel('Session name').fill('Recovery run');
  await page.getByRole('combobox', { name: 'Day', exact: true }).selectOption('2');
  await page.getByRole('button', { name: 'Save session' }).click();
  await expect(page.locator('.event').filter({ hasText: 'Recovery run' })).toHaveCount(1);

  await page.getByRole('button', { name: 'Daily readiness', exact: true }).click();
  await page.getByLabel('Hours slept').fill('7.5');
  await page.getByRole('combobox', { name: 'Fatigue', exact: true }).selectOption('2');
  await page.getByRole('combobox', { name: 'Muscle soreness', exact: true }).selectOption('2');
  await page.getByRole('combobox', { name: 'Training preference', exact: true }).selectOption('light');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByRole('table')).toContainText('7.5 h');

  await page.getByRole('button', { name: 'Training calendar', exact: true }).click();
  await page.getByRole('button', { name: 'Add session' }).click();
  await page.getByLabel('Session name').fill('Club practice');
  await page.getByRole('combobox', { name: 'Type', exact: true }).selectOption('practice');
  await page.getByRole('combobox', { name: 'Day', exact: true }).selectOption('2');
  await page.getByLabel('Start time', { exact: true }).fill('13:00');
  await page.getByRole('button', { name: 'Preview team event' }).click();
  await expect(page.locator('#team-preview')).toContainText('Recovery run');
  await page.getByRole('button', { name: 'Confirm and save' }).click();
  await expect(page.locator('.event').filter({ hasText: 'Club practice' })).toHaveCount(1);

  const eventCard = page.locator('.event').filter({ hasText: 'Club practice' });
  await eventCard.getByText('Log result').click();
  await eventCard.getByLabel('Actual minutes').fill('75');
  await eventCard.getByLabel('Session effort, 0–10').fill('6');
  await eventCard.getByRole('button', { name: 'Mark complete' }).click();
  await page.getByRole('button', { name: 'Daily readiness' }).click();
  await expect(page.getByText('450 AU')).toBeVisible();

  await page.getByRole('button', { name: 'Single-week AI workouts', exact: true }).click();
  await page.getByRole('combobox', { name: 'Playing position', exact: true }).selectOption('GK');
  await page.getByRole('button', { name: 'Generate training suggestions' }).click();
  await expect(page.getByText('Review proposed workouts')).toBeVisible();
  await page.getByRole('button', { name: /Save \d selected workout/ }).click();
  await expect(page.locator('.session-instructions').first()).toBeAttached();

  await page.getByRole('button', { name: 'Full Road to Pro plan', exact: true }).click();
  await page.getByRole('combobox', { name: 'Program length', exact: true }).selectOption('4');
  await page.getByRole('button', { name: 'Generate 4-week program' }).click();
  await expect(page.locator('.program-week')).toHaveCount(4);
  await page.getByRole('button', { name: 'Deselect all' }).click();
  await page.locator('.program-workout input:enabled').first().check();
  await page.getByRole('button', { name: /Approve and save/ }).click();
  await expect(page.getByRole('heading', { name: 'Training calendar' })).toBeVisible();
  await page.getByRole('button', { name: 'Change history', exact: true }).click();
  await expect(page.locator('.history').first()).toContainText('Program approved');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
