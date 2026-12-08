import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { accessCookie, validAccess } from '../access';

export const isOwner = cache(async () => {
  const token = (await cookies()).get(accessCookie)?.value;
  return validAccess(token, process.env.ACCESS_PIN);
});

export async function requireOwner() {
  if (!(await isOwner())) redirect('/unlock');
}
