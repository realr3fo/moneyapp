import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function UnlockPage({ searchParams }: {
  searchParams: Promise<{ invalid?: string }>;
}) {
  if (!process.env.ACCESS_PIN) redirect("/");
  const { invalid } = await searchParams;
  return (
    <section className="card stack">
      <h1 className="page-title">Unlock moneyapp</h1>
      <form className="stack" action="/unlock/session" method="post">
        <label className="field" htmlFor="pin">
          Access PIN
          <input id="pin" name="pin" type="password" autoComplete="current-password" maxLength={128} required />
        </label>
        {invalid && <p role="alert">That PIN didn’t match.</p>}
        <button className="btn btn-primary" type="submit">Unlock</button>
      </form>
    </section>
  );
}
