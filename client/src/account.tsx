import React, { useEffect, useState, type ReactNode } from 'react';
import type { SupabaseClient, Session as AuthSession } from '@supabase/supabase-js';
import { Privacy } from './privacy';
import { ArrowRight, Mail } from 'lucide-react';
import type { PublicConfig } from '../../shared/types';

let browserAuth: SupabaseClient | undefined;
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

export type Identity = { mode: PublicConfig['mode']; name: string; aiConfigured: boolean; supportEmail?: string; signOut?: () => Promise<void> };

function EmailSignIn({ client, config }: { client: SupabaseClient; config: PublicConfig }) {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function send(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setMessage(''); setError('');
    try {
      const result = await client.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: window.location.origin } });
      if (result.error) throw result.error;
      setMessage('Check your email and open the sign-in link in this browser.');
    } catch { setError('The sign-in email could not be sent. Check the address and try again.'); }
    finally { setBusy(false); }
  }
  return <main className="account-screen"><section className="panel account-card">
    <div className="eyebrow">ROAD TO PRO</div><h1>Athlete sign-in</h1>
    <p>Enter your email to open your private training calendar or create your athlete account.</p>
    <form onSubmit={send}><label className="field-label">Email address<input autoComplete="email" type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
      <button className="primary" disabled={busy}><Mail size={17}/>{busy ? 'Sending…' : 'Email me a sign-in link'}</button></form>
    {message && <p role="status" className="notice">{message}</p>}{error && <p role="alert" className="error">{error}</p>}
    <Privacy mode={config.mode} aiConfigured={config.aiConfigured} supportEmail={config.supportEmail}/>
  </section></main>;
}

export function AccountGate({ children }: { children: (identity: Identity) => ReactNode }) {
  const [config, setConfig] = useState<PublicConfig>();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [linkError, setLinkError] = useState('');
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
          browserAuth = createClient(config.url, config.publishableKey, { auth: { flowType: 'pkce' } });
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
            if (active) { setSession(current); setLoading(false); }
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
  if (config.mode === 'accounts' && !session) return <>{linkError && <p role="alert" className="error">{linkError}</p>}<EmailSignIn client={browserAuth!} config={config}/></>;
  const name = session?.user.email ?? (config.mode === 'legacy' ? 'Personal calendar' : 'Demo athlete');
  const signOut = async () => { const { error } = await browserAuth!.auth.signOut({ scope: 'local' }); if (error) throw error; };
  return <React.Fragment key={session?.user.id ?? config.mode}>{children({ name, mode: config.mode, supportEmail: config.supportEmail, aiConfigured: config.aiConfigured === true, signOut: session ? signOut : undefined })}</React.Fragment>;
}
