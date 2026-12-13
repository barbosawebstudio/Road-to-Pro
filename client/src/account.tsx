import React, { useEffect, useState, type ReactNode } from 'react';
import type { SupabaseClient, Session as AuthSession } from '@supabase/supabase-js';
import { Privacy } from './privacy';
import { AuthShowcase } from './visuals';
import { ArrowRight, Mail } from 'lucide-react';
import type { PublicConfig } from '../../shared/types';

let browserAuth: SupabaseClient | undefined;
const rememberKey = 'rtp-session-only';
const authMemory = new Map<string, string>();
function sessionOnly() { try { return sessionStorage.getItem(rememberKey) === 'yes'; } catch { return true; } }
function rememberSession(remember: boolean) { try { if (remember) sessionStorage.removeItem(rememberKey); else sessionStorage.setItem(rememberKey, 'yes'); } catch { /* Browser storage unavailable: use memory. */ } }
const authStorage = {
  getItem(key: string): string | null { try { return (sessionOnly() ? sessionStorage : localStorage).getItem(key); } catch { return authMemory.get(key) ?? null; } },
  setItem(key: string, value: string) { try { (sessionOnly() ? sessionStorage : localStorage).setItem(key, value); } catch { authMemory.set(key, value); } },
  removeItem(key: string) { try { (sessionOnly() ? sessionStorage : localStorage).removeItem(key); } catch { /* fall through */ } authMemory.delete(key); },
};
export async function api<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (browserAuth) {
    const { data, error } = await browserAuth.auth.getSession();
    if (error || !data.session) throw new Error('Sign in again to open your calendar');
    headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, { method, headers, signal,
      body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(method === 'GET' ? 'Connection lost. Reconnect and try again.' :
      'Connection lost. Reconnect and refresh your calendar to check whether your change was saved.');
  }
  let data;
  try { data = await response.json(); }
  catch { throw new Error('The service returned an unreadable response. Refresh your calendar before retrying.'); }
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status})`);
  return data as T;
}

export type Identity = { mode: PublicConfig['mode']; name: string; firstName?: string; aiConfigured: boolean; supportEmail?: string; signOut?: () => Promise<void>; accountSettings?: ReactNode };


type AuthMode = 'signin' | 'signup' | 'code' | 'recovery';
const passwordOK = (value: string) => value.length >= 12 && new TextEncoder().encode(value).length <= 72 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value);
function PasswordField({ label, value, onChange, fresh = false }: { label: string; value: string; onChange: (value: string) => void; fresh?: boolean }) {
  const [show, setShow] = useState(false);
  return <div className="auth-password"><label className="field-label">{label}<input type={show ? 'text' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} required value={value} onChange={e => onChange(e.target.value)} /></label><button type="button" className="secondary" aria-label={(show ? 'Hide ' : 'Show ') + label.toLowerCase()} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button></div>;
}
function NewPassword({ password, setPassword, confirmation, setConfirmation }: { password: string; setPassword: (value: string) => void; confirmation: string; setConfirmation: (value: string) => void }) {
  const strength = [password.length >= 12, /[a-z]/.test(password), /[A-Z]/.test(password), /[0-9]/.test(password)].filter(Boolean).length;
  return <><PasswordField label="New password" value={password} onChange={setPassword} fresh/><progress aria-label="Password strength" value={strength} max={4}/><small>12–72 characters, including uppercase, lowercase and a number.</small><PasswordField label="Confirm password" value={confirmation} onChange={setConfirmation} fresh/></>;
}
function EmailSignIn({ client, config, onRecovery }: { client: SupabaseClient; config: PublicConfig; onRecovery: (pending: boolean) => void }) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [remember, setRemember] = useState(() => !sessionOnly());
  const [email, setEmail] = useState('');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [ack, setAck] = useState(false);
  const [token, setToken] = useState('');
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!cooldown) return; const id = window.setTimeout(() => setCooldown(v => Math.max(0, v - 1)), 1000); return () => window.clearTimeout(id); }, [cooldown]);
  function switchMode(next: AuthMode) {
    setMode(next); setPassword(''); setConfirmation(''); setToken(''); setSent(false); setMessage(''); setError('');
  }
  async function sendCode(resend = false) {
    const address = email.trim();
    if (mode === 'signup') {
      if (resend) {
        const result = await client.auth.resend({ type: 'signup', email: address }); if (result.error) throw result.error;
      } else {
        const result = await client.auth.signUp({ email: address, password, options: { data: { first_name: first.trim(), last_name: last.trim(), privacy_acknowledged: true }, emailRedirectTo: window.location.origin } }); if (result.error) throw result.error;
      }
    } else if (mode === 'recovery') {
      const result = await client.auth.resetPasswordForEmail(address, { redirectTo: window.location.origin }); if (result.error) throw result.error;
    } else {
      const result = await client.auth.signInWithOtp({ email: address, options: { shouldCreateUser: false, emailRedirectTo: window.location.origin } }); if (result.error) throw result.error;
    }
    setSent(true); setCooldown(60); setPassword(''); setConfirmation('');
    setMessage('If the address is eligible, a verification email will arrive shortly. Check Spam and enter the newest code below.');
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (busy) return;
    setError(''); setMessage('');
    if (!sent && mode === 'signup' && (!first.trim() || !last.trim() || !ack || !passwordOK(password) || password !== confirmation)) {
      setError('Complete your name and privacy acknowledgement, and enter matching passwords meeting the requirements.'); return;
    }
    if (!sent) rememberSession(remember);
    setBusy(true);
    try {
      if (sent) {
        if (!/^\d{6}$/.test(token)) { setError('Enter the six-digit code.'); return; }
        if (mode === 'recovery') onRecovery(true);
        const result = await client.auth.verifyOtp({ email: email.trim(), token, type: mode === 'recovery' ? 'recovery' : 'email' });
        if (result.error || !result.data.session) { onRecovery(false); throw result.error ?? new Error('Missing session'); }
      } else if (mode === 'signin') {
        const result = await client.auth.signInWithPassword({ email: email.trim(), password }); if (result.error) throw result.error;
      } else { await sendCode(); }
    } catch {
      onRecovery(false);
      setError(sent ? 'That code could not be verified. Check the newest email or request another code.' : mode === 'signin' ? 'Unable to sign in. Check your details, or use an email code to access an existing account.' : 'Unable to complete the request. Check your details and try again later.');
    } finally { setBusy(false); }
  }
  async function resend() {
    if (busy || cooldown) return;
    setBusy(true); setError(''); setMessage('');
    try { await sendCode(true); } catch { setError('Unable to send another email. Please try again later.'); }
    finally { setBusy(false); }
  }
  async function legacyLink() {
    if (busy || cooldown) return;
    rememberSession(remember);
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await client.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: window.location.origin, shouldCreateUser: false } });
      if (result.error) throw result.error;
      setMode('code'); setSent(true); setCooldown(60); setPassword(''); setMessage('Check your email and open the sign-in link in this browser, or enter the email code above.');
    } catch { setError('The sign-in email could not be sent. Check the address and try again.'); }
    finally { setBusy(false); }
  }
  return <main className="account-screen premium-auth"><AuthShowcase/><section className="panel account-card auth-v7">
    <div className="eyebrow">ROAD TO PRO · ATHLETE PERFORMANCE</div>
    <h1>{sent ? 'Verify your email' : mode === 'signup' ? 'Create athlete account' : mode === 'recovery' ? 'Reset your password' : 'Athlete sign-in'}</h1>
    <p>{sent ? 'Enter the code from your email.' : mode === 'signup' ? 'Build your private training calendar.' : mode === 'recovery' ? 'Verify your email before choosing a new password.' : 'Your training. Your progress. Your road to pro.'}</p>
    <form onSubmit={submit} className="auth-form">
      {!sent && mode === 'signup' && <div className="auth-names"><label className="field-label">First name<input autoComplete="given-name" required maxLength={80} value={first} onChange={e => setFirst(e.target.value)}/></label><label className="field-label">Last name<input autoComplete="family-name" required maxLength={80} value={last} onChange={e => setLast(e.target.value)}/></label></div>}
      <label className="field-label">Email address<input autoComplete="email" type="email" required readOnly={sent} value={email} onChange={e => setEmail(e.target.value)} /></label>
      {sent ? <label className="field-label">Verification code<input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={token} onChange={e => setToken(e.target.value.replace(/\D/g,''))}/></label> :
       mode === 'signin' ? <PasswordField label="Password" value={password} onChange={setPassword}/> :
       mode === 'signup' ? <><NewPassword password={password} setPassword={setPassword} confirmation={confirmation} setConfirmation={setConfirmation}/><label className="auth-check"><input type="checkbox" checked={ack} required onChange={e => setAck(e.target.checked)}/> I acknowledge the privacy and support information below.</label></> : null}
      {!sent && <label className="auth-check"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)}/> Remember me on this device</label>}
      <button className="primary" disabled={busy || (!sent && mode !== 'signin' && cooldown > 0)}>{busy ? 'Please wait…' : sent ? 'Verify code' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send verification code'}</button>
      {sent && <button type="button" className="secondary" disabled={busy || cooldown > 0} onClick={() => void resend()}>{cooldown ? 'Resend in ' + cooldown + 's' : 'Resend code'}</button>}
      {mode === 'signin' && !sent && <button type="button" className="secondary" disabled={busy || cooldown > 0 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())} onClick={() => void legacyLink()}><Mail size={17}/>Email me a sign-in link</button>}
    </form>
    <div className="auth-links">{mode !== 'signin' && <button className="secondary" disabled={busy} onClick={() => switchMode('signin')}>Back to sign in</button>}{mode === 'signin' && <><button className="secondary" disabled={busy} onClick={() => switchMode('signup')}>Create an account</button><button className="secondary" disabled={busy} onClick={() => switchMode('code')}>Sign in with an email code</button><button className="secondary" disabled={busy} onClick={() => switchMode('recovery')}>Forgot password?</button></>}</div>
    {message && <p role="status" className="notice">{message}</p>}{error && <p role="alert" className="error">{error}</p>}
    <Privacy mode={config.mode} aiConfigured={config.aiConfigured} supportEmail={config.supportEmail}/>
  </section></main>;
}

function PasswordReset({ client, done }: { client: SupabaseClient; done: () => void }) {
  const [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setError('');
    if (!passwordOK(password) || password !== confirmation) { setError('Enter matching passwords meeting the requirements.'); return; }
    setBusy(true);
    try { const result = await client.auth.updateUser({ password }); if (result.error) throw result.error; done(); }
    catch { setError('Password could not be updated. Request a new recovery code if needed.'); }
    finally { setBusy(false); }
  }
  return <main className="account-screen"><section className="panel account-card auth-v7"><div className="eyebrow">ROAD TO PRO</div><h1>Choose a new password</h1><form className="auth-form" onSubmit={save}><NewPassword {...{password,setPassword,confirmation,setConfirmation}}/><button className="primary" disabled={busy}>Save password</button></form>{error && <p role="alert" className="error">{error}</p>}</section></main>;
}

function AthleteSettings({ client, session }: { client: SupabaseClient; session: AuthSession }) {
  const [first, setFirst] = useState(String(session.user.user_metadata?.first_name ?? ''));
  const [last, setLast] = useState(String(session.user.user_metadata?.last_name ?? ''));
  const [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent, kind: 'profile' | 'password') {
    e.preventDefault(); if (busy) return; setMessage('');
    if (kind === 'password' && (!passwordOK(password) || password !== confirmation)) { setMessage('Enter matching passwords meeting the requirements.'); return; }
    setBusy(true);
    try {
      const result = await client.auth.updateUser(kind === 'password' ? { password } : { data: { first_name: first.trim(), last_name: last.trim() } });
      if (result.error) throw result.error;
      setPassword(''); setConfirmation(''); setMessage(kind === 'password' ? 'Password saved. Use it next time you sign in.' : 'Profile saved.');
    } catch { setMessage('Could not save changes. Sign in again or use password recovery if needed.'); }
    finally { setBusy(false); }
  }
  return <details className="panel auth-settings"><summary>Account settings</summary><p>{session.user.email}</p><form className="auth-form" onSubmit={e => void save(e,'profile')}><div className="auth-names"><label className="field-label">First name<input required maxLength={80} autoComplete="given-name" value={first} onChange={e => setFirst(e.target.value)}/></label><label className="field-label">Last name<input required maxLength={80} autoComplete="family-name" value={last} onChange={e => setLast(e.target.value)}/></label></div><button className="secondary" disabled={busy}>Save profile</button></form><h3>Create or change your password</h3><form className="auth-form" onSubmit={e => void save(e,'password')}><NewPassword {...{password,setPassword,confirmation,setConfirmation}}/><button className="secondary" disabled={busy}>Save password</button></form>{message && <p role="status">{message}</p>}</details>;
}

export function AccountGate({ children }: { children: (identity: Identity) => ReactNode }) {
  const [config, setConfig] = useState<PublicConfig>();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [linkError, setLinkError] = useState('');
  const [recovery, setRecovery] = useState(false);
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    async function init() {
      try {
        const response = await fetch('/api/config');
        if (!response.ok) throw new Error('Unable to open the workspace');
        const config: PublicConfig = await response.json();
        if (config.mode === 'accounts') {
          const { createClient } = await import('@supabase/supabase-js');
          if (!active) return;
          const link = new URL(window.location.href);
          const fragment = new URLSearchParams(link.hash.slice(1));
          const failedLink = link.searchParams.has('error') || fragment.has('error');
          if (failedLink) {
            window.history.replaceState(null, '', '/');
            setLinkError('That sign-in link could not be used. Request a fresh link.');
          }
          browserAuth = createClient(config.url, config.publishableKey, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, storage: authStorage } });
          if (!failedLink && link.pathname === '/auth/confirm') {
            const hash = link.searchParams.get('token_hash');
            window.history.replaceState(null, '', '/');
            if (hash && link.searchParams.get('type') === 'email') {
              const { error } = await browserAuth.auth.verifyOtp({ token_hash: hash, type: 'email' });
              if (active && error) setLinkError('That sign-in link has expired. Request a fresh link.');
            } else if (active) setLinkError('The sign-in link is incomplete. Request a fresh link.');
          }
          if (!active) return;
          const { data } = browserAuth.auth.onAuthStateChange((_event, current) => {
            if (active) { if (_event === 'PASSWORD_RECOVERY') setRecovery(true); setSession(current); setLoading(false); }
          });
          unsubscribe = () => data.subscription.unsubscribe();
        } else if (active) { setLoading(false); }
        if (active) setConfig(config);
      } catch { if (active) { setLoading(false); setError('The training workspace could not be opened.'); } }
    }
    void init();
    return () => { active = false; unsubscribe?.(); };
  }, []);
  if (error) return <main className="account-screen"><section className="panel"><p role="alert">{error}</p>
    <button className="primary" onClick={() => window.location.reload()}>Retry <ArrowRight size={16}/></button></section></main>;
  if (loading || !config) return <main className="account-screen" role="status">Opening your training calendar…</main>;
  if (config.mode === 'accounts' && !session) return <>{linkError && <p role="alert" className="error">{linkError}</p>}<EmailSignIn client={browserAuth!} config={config} onRecovery={setRecovery}/></>;
  if (session && recovery) return <PasswordReset client={browserAuth!} done={() => setRecovery(false)}/>;
  const name = session?.user.email ?? (config.mode === 'legacy' ? 'Personal calendar' : 'Demo athlete');
  const signOut = async () => { const { error } = await browserAuth!.auth.signOut({ scope: 'local' }); if (error) throw error; };
  return <React.Fragment key={session?.user.id ?? config.mode}>{children({ name, firstName: typeof session?.user.user_metadata?.first_name === 'string' ? session.user.user_metadata.first_name.trim().slice(0,80) : undefined, mode: config.mode, supportEmail: config.supportEmail, aiConfigured: config.aiConfigured === true, signOut: session ? signOut : undefined, accountSettings: session ? <AthleteSettings client={browserAuth!} session={session}/> : undefined })}</React.Fragment>;
}
