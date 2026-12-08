'use server';

import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { cookies, headers } from 'next/headers';
import { redirect, RedirectType } from 'next/navigation';
import { accessCookie, accessDuration, accessToken, sameSecret, usablePassphrase } from '@/lib/access';
import { sql } from '@/db';

async function loginBucket(passphrase: string) {
  // Trust only the client IP set by Vercel. Reserve one bucket for the local or missing-header case.
  const ip = process.env.VERCEL === '1' ? (await headers()).get('x-vercel-forwarded-for') : null;
  if (!ip || !isIP(ip)) return 65_536;
  // Bound storage without persisting IP addresses.
  return createHmac('sha256', passphrase).update('moneyapp-login:' + ip).digest().readUInt16BE();
}

async function takeLoginAttempt(bucket: number) {
  if (!sql) return false;
  const rows = await sql`
    insert into owner_login_limit as login_limit (id, window_start, attempts)
    values (${bucket}, date_trunc('minute', statement_timestamp()), 1)
    on conflict (id) do update
      set window_start = greatest(login_limit.window_start, excluded.window_start),
          attempts = case when login_limit.window_start < excluded.window_start
                         then 1 else login_limit.attempts + 1 end
      where login_limit.window_start < excluded.window_start or login_limit.attempts < 10
    returning id
  `;
  return rows.length === 1;
}

export async function signIn(form: FormData) {
  const passphrase = process.env.ACCESS_PIN;
  if (!usablePassphrase(passphrase)) redirect('/unlock');

  const supplied = form.get('passphrase');
  if (!(await takeLoginAttempt(await loginBucket(passphrase)))) redirect('/unlock?limited=1');
  if (!usablePassphrase(supplied) || !sameSecret(supplied, passphrase)) redirect('/unlock?invalid=1');

  (await cookies()).set(accessCookie, accessToken(passphrase), {
    path: '/',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: accessDuration,
  });
  redirect('/', RedirectType.replace);
}

export async function signOut() {
  (await cookies()).delete(accessCookie);
  redirect('/', RedirectType.replace);
}
