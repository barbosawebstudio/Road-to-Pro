# V7 authentication rollout — draft, not production-ready

This upgrade uses existing Supabase Auth user IDs and the existing training API. No training schema migration or user deletion is required. Do not import or recreate existing users. Existing passwordless athletes can sign in by code, open Account settings, and create a password. The original magic-link callback and existing privacy/export/deletion-request tools remain.

## Safe rollout sequence

1. Review the draft pull request; require all CI checks and verify the existing training suite remains green.
2. Back up the existing database and record the current Auth settings and email template bodies. Do not change the live templates while V6 users still depend on links. Use an isolated Supabase test project for real test accounts first; do not use production credentials or data in preview deployments.
3. In the test project's Authentication > Providers > Email, enable email signups and Confirm email. Set minimum password length to 12 and configure required characters to match the UI where available. Set OTP length to 6 and expiration to 600 seconds. Review server-side rate limits, enable CAPTCHA before public registration as appropriate, and enable password-change security notifications. Client validation/cooldown are usability features, not server security controls.
4. Authentication > Emails > Templates: update the Confirm signup, Magic link, and Reset password templates. Use the matching subject and HTML below. Supabase expands the literal {{ .Token }} variable. Test all three using the deployed preview and real desktop and phone browsers. SMTP settings do not need to be changed for this feature.
5. After successful staging tests, merge/deploy V7, then apply the validated email template updates to production. During the brief transition the legacy link remains available. Confirm the Site URL and redirect allow-list still target the existing HTTPS Render URL. Do not add wildcard origins.
6. Test with a new disposable athlete and an existing athlete: code registration, invalid/expired code, resend, password sign-in, sign-out, refresh, remember-me checked/unchecked, email code sign-in, recovery, setting a password on an existing account, account profile changes, data export, separate accounts and independent training records. Confirm the same existing user ID and calendar survive the upgrade.
7. If anything fails, restore previous templates and settings, and redeploy the prior commit. Never delete users as a rollback step.

## Email templates

For the beta, keep the link in the signup and magic-link templates until the phone/code flows have passed staging. The code avoids switching browsers. Link scanners may consume links, so prefer code-only templates after migration (the legacy link button also offers code entry). Do not expose or log actual codes.

### Confirm signup
Subject: Confirm your Road to Pro account

```html
<h2>Welcome to Road to Pro</h2>
<p>Enter this verification code in your Road to Pro registration screen:</p>
<p style="font-size:30px;font-weight:700;letter-spacing:6px">{{ .Token }}</p>
<p>Alternatively, <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email">confirm your account</a>.</p>
<p>If you did not request this, ignore this email. Never share your verification code.</p>
```

### Magic link / email code
Subject: Your Road to Pro sign-in code

```html
<h2>Road to Pro sign-in</h2>
<p>Enter this code on the sign-in screen:</p>
<p style="font-size:30px;font-weight:700;letter-spacing:6px">{{ .Token }}</p>
<p>Alternatively, <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email">sign in</a>.</p>
<p>If you did not request this, ignore this email. Never share your verification code.</p>
```

### Reset password
Subject: Reset your Road to Pro password

```html
<h2>Reset your Road to Pro password</h2>
<p>Enter this code on the password recovery screen:</p>
<p style="font-size:30px;font-weight:700;letter-spacing:6px">{{ .Token }}</p>
<p>If you did not request this, ignore this email. Never share your verification code.</p>
```

## Remaining launch gates

- Automated browser fixtures simulate the provider; they do not prove SMTP delivery, production configuration or real account security.
- Real iOS Safari and Android Chrome testing is required.
- Terms of service and privacy policy need owner/legal approval before public paid signup; the current registration checkbox is a privacy acknowledgement, not a substitute for those policies.
- Email address changes are not yet implemented in the UI; handle through verified support until a secure dual-email confirmation flow is tested. Never manually change an address without verification.
- Confirm secure password-change/reauthentication settings, server-side rate limits, RLS and backup restoration. If secure password change requests a nonce, the current UI will direct the athlete to recovery; test that route.
- Gmail SMTP is suitable only for a small beta; configure authenticated transactional email before scaling. Rotate any previously exposed credentials.
- Do not merge solely because the interface looks complete.

References: https://supabase.com/docs/guides/auth/auth-email-templates and https://supabase.com/docs/guides/auth/passwords and https://supabase.com/docs/guides/auth/auth-email-passwordless
