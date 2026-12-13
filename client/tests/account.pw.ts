import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('email sign-in, return link and sign-out with a simulated identity provider', async ({ page }) => {
  const provider = 'https://athlete-test.invalid';
  const email = 'athlete@example.invalid';
  const base64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const id = 'a0000000-0000-4000-8000-000000000001';
  const access = [base64({ alg: 'HS256', typ: 'JWT' }), base64({ sub: id, exp: Math.floor(Date.now() / 1000) + 3600 }), 'Zml4dHVyZQ'].join('.');
  const calls: string[] = [];
  let bearer = '';
  await page.route('**/api/config', route => route.fulfill({ json: { mode: 'accounts', url: provider, publishableKey: 'sb_publishable_fixture', supportEmail: 'team@example.invalid' } }));
  await page.route('**/api/plan?*', route => {
    bearer = route.request().headers().authorization;
    const week = new URL(route.request().url()).searchParams.get('week');
    return route.fulfill({ json: { version: 1, weekStart: week, weeks: {}, sessions: [], history: [],
      rules: { morning: '04:00', afternoon: '13:00', blockedDays: [], matchBufferDays: 1, maxDailyMinutes: 180 } } });
  });
  await page.route(provider + '/auth/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    calls.push(path);
    if (path.endsWith('/verify')) {
      const body = route.request().postDataJSON();
      expect(body.token_hash).toBe('fixture-email-link');
      return route.fulfill({ json: { access_token: access, refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600,
        user: { id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } } });
    }
    return route.fulfill({ json: {} });
  });

  await page.goto('/#error=access_denied&error_code=otp_expired');
  await expect(page.getByRole('alert')).toContainText('Request a fresh link');
  expect(page.url()).not.toContain('otp_expired');
  await page.getByText('Privacy & support', {exact:true}).click();
  await expect(page.getByRole('link', {name:'email support'})).toHaveAttribute('href','mailto:team@example.invalid');
  await expect(page.getByRole('link', {name:'request account deletion'})).toBeVisible();
  await expect(page.getByRole('button', {name:'Download training data'})).toHaveCount(0);
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await expect(page.getByRole('status')).toContainText('Check your email');
  await page.goto('/auth/confirm?token_hash=fixture-email-link&type=email');
  await expect(page.getByRole('heading', { name: 'Training calendar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add session' })).toBeEnabled();
  expect(bearer).toBe('Bearer ' + access);
  expect(page.url()).not.toContain('token_hash');
  await page.getByText('Privacy & support', {exact:true}).click();
  const data = {version:2, weeks:{}, history:[], marker:'private fixture'};
  await page.route('**/api/plan', route => route.abort());
  const exportButton = page.getByRole('button', {name:'Download training data'});
  await exportButton.click();
  await expect(page.getByText('Download failed.',{exact:false})).toBeVisible();
  await page.route('**/api/plan', route => {
    expect(route.request().headers().authorization).toBe('Bearer '+access);
    return route.fulfill({json:data});
  });
  const downloaded = page.waitForEvent('download');
  await exportButton.click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe('road-to-pro-training-data.json');
  expect(JSON.parse(await readFile((await file.path())!, 'utf8'))).toEqual(data);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Athlete sign-in' })).toBeVisible();
  expect(calls).toEqual(expect.arrayContaining(['/auth/v1/otp', '/auth/v1/verify', '/auth/v1/logout']));
});

test('password, registration OTP and recovery flows with simulated identity provider', async ({ page }) => {
  const provider = 'https://athlete-v7.invalid';
  const email = 'athlete@example.invalid';
  const password = 'StrongFixture123';
  const id = 'a0000000-0000-4000-8000-000000000002';
  const base64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access = [base64({alg:'HS256',typ:'JWT'}),base64({sub:id,exp:Math.floor(Date.now()/1000)+3600}),'Zml4dHVyZQ'].join('.');
  const user = {id,email,aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{first_name:'Test',last_name:'Athlete'},created_at:'2026-01-01T00:00:00Z'};
  const session = {access_token:access,refresh_token:'fixture-refresh',token_type:'bearer',expires_in:3600,user};
  const requests: {path:string; body:Record<string,unknown>}[] = [];
  let validPassword = password;
  await page.route('**/api/config', route => route.fulfill({json:{mode:'accounts',url:provider,publishableKey:'sb_publishable_fixture'}}));
  await page.route('**/api/plan?*', route => route.fulfill({json:{version:1,weekStart:new URL(route.request().url()).searchParams.get('week'),weeks:{},sessions:[],history:[],rules:{morning:'04:00',afternoon:'13:00',blockedDays:[],matchBufferDays:1,maxDailyMinutes:180}}}));
  await page.route(provider+'/auth/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const body = route.request().postDataJSON() ?? {};
    requests.push({path,body});
    if (path.endsWith('/signup')) return route.fulfill({json:user});
    if (path.endsWith('/verify')) {
      if (body.token !== '123456') return route.fulfill({status:400,json:{message:'Invalid code',error_code:'otp_expired'}});
      return route.fulfill({json:session});
    }
    if (path.endsWith('/token')) {
      if (body.password !== validPassword) return route.fulfill({status:400,json:{message:'Invalid login credentials',error_code:'invalid_credentials'}});
      return route.fulfill({json:session});
    }
    if (path.endsWith('/user')) {
      if (typeof body.password === 'string') validPassword = body.password;
      return route.fulfill({json:user});
    }
    return route.fulfill({json:{}});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Create an account'}).click();
  await page.getByLabel('First name').fill('Test');
  await page.getByLabel('Last name').fill('Athlete');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('New password',{exact:true}).fill(password);
  await page.getByLabel('Confirm password',{exact:true}).fill(password);
  await page.getByRole('checkbox',{name:'I acknowledge',exact:false}).check();
  await page.getByRole('button',{name:'Create account',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Verify your email'})).toBeVisible();
  expect(requests.find(x=>x.path.endsWith('/signup'))?.body.email).toBe(email);
  await page.getByLabel('Verification code').fill('000000');
  await page.getByRole('button',{name:'Verify code'}).click();
  await expect(page.getByRole('alert')).toContainText('could not be verified');
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button',{name:'Verify code'}).click();
  await expect(page.getByRole('heading',{name:'Training calendar'})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading',{name:'Training calendar'})).toBeVisible();
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Training calendar'})).toBeVisible();
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.getByRole('button',{name:'Forgot password?'}).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button',{name:'Send verification code'}).click();
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button',{name:'Verify code'}).click();
  await expect(page.getByRole('heading',{name:'Choose a new password'})).toBeVisible();
  await page.getByLabel('New password',{exact:true}).fill('AnotherFixture456');
  await page.getByLabel('Confirm password',{exact:true}).fill('AnotherFixture456');
  await page.getByRole('button',{name:'Save password',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Training calendar'})).toBeVisible();
  expect(requests.some(x=>x.path.endsWith('/recover'))).toBe(true);
  expect(requests.some(x=>x.path.endsWith('/verify') && x.body.type==='recovery')).toBe(true);
  expect(validPassword).toBe('AnotherFixture456');
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.getByRole('button',{name:'Sign in with an email code'}).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button',{name:'Send verification code'}).click();
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button',{name:'Verify code'}).click();
  await expect(page.getByRole('heading',{name:'Training calendar'})).toBeVisible();
  expect(requests.some(x=>x.path.endsWith('/otp') && x.body.create_user===false)).toBe(true);
});
