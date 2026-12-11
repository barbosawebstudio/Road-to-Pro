import { createClient } from '@supabase/supabase-js';
import type { Request, Response } from 'express';
import { demoRepository, PlanStore, postgresRepository } from './store';

export type Workspace = { owner: string; store: PlanStore };
import type { PublicConfig } from '../../shared/types';
export type Runtime = { config: PublicConfig; resolve(token?: string): Promise<Workspace | null> };
export const workspace = (res: Response): Workspace => res.locals.workspace;

function isPublicKey(key: string) {
  if (key.startsWith('sb_publishable_')) return true;
  try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'anon'; }
  catch { return false; }
}
export function buildRuntime(env: NodeJS.ProcessEnv): Runtime {
  const url = env.SUPABASE_URL;
  const secret = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY;
  const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
  if (url && secret && publishableKey && isPublicKey(publishableKey) && !isPublicKey(secret)) {
    if (env.NODE_ENV === 'production' && new URL(url).protocol !== 'https:') throw new Error('Supabase account connections require HTTPS in production');
    const writer = createClient(url, secret, { auth });
    const verifier = createClient(url, publishableKey, { auth });
    return { config: { mode: 'accounts', url, publishableKey }, async resolve(token) {
      if (!token) return null;
      const { data, error } = await verifier.auth.getUser(token);
      if (error && (!error.status || error.status >= 500)) throw new Error('AUTH_UNAVAILABLE');
      if (error || !data.user) return null;
      const reader = createClient(url, publishableKey, { auth, global: { headers: { Authorization: `Bearer ${token}` } } });
      return { owner: data.user.id, store: new PlanStore(postgresRepository(reader, writer, data.user.id)) };
    } };
  }
  if (env.NODE_ENV === 'production') throw new Error('Production requires Supabase athlete accounts. Configure URL, publishable key and server secret.');
  if (url && secret && !publishableKey) {
    const db = createClient(url, secret, { auth });
    return { config: { mode: 'legacy' }, async resolve() { return { owner: 'legacy', store: new PlanStore(postgresRepository(db, db)) }; } };
  }
  if (url || secret || publishableKey) throw new Error('Incomplete or invalid Supabase configuration. Check the publishable key and server secret.');
  return { config: { mode: 'demo' }, async resolve() { return { owner: 'demo', store: new PlanStore(demoRepository()) }; } };
}

export function localRequest(req: Request) {
  const local = (s: string) => ['localhost', '127.0.0.1', '[::1]'].includes(s);
  try { return local(req.hostname) && (!req.headers.origin || local(new URL(req.headers.origin).hostname)); }
  catch { return false; }
}
