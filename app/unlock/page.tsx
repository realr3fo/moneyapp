import Link from 'next/link';
import { redirect } from 'next/navigation';
import { usablePassphrase } from '@/lib/access';
import { isOwner } from '@/lib/auth/owner';
import { signIn } from './actions';

export const dynamic = 'force-dynamic';

export default async function UnlockPage({ searchParams }: {
  searchParams: Promise<{ invalid?: string; limited?: string }>;
}) {
  if (await isOwner()) redirect('/');
  const { invalid, limited } = await searchParams;
  const configured = usablePassphrase(process.env.ACCESS_PIN);

  return (
    <section className="card stack">
      <h1 className="page-title">Owner sign-in</h1>
      {configured ? (
        <form className="stack" action={signIn}>
          <label className="field" htmlFor="passphrase">
            Owner passphrase
            <input id="passphrase" name="passphrase" type="password" autoComplete="current-password" maxLength={128} required />
          </label>
          {invalid && <p role="alert">That passphrase didn’t match.</p>}
          {limited && <p role="alert">Too many attempts. Try again in a minute.</p>}
          <button className="btn btn-primary" type="submit">Sign in</button>
        </form>
      ) : <p role="status">Owner sign-in is unavailable.</p>}
      <Link className="btn btn-ghost" href="/">Back to monthly spending</Link>
    </section>
  );
}
