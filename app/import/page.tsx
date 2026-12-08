import { requireOwner } from '@/lib/auth/owner';
import { listImports } from '@/lib/import/actions';
import { ImportClient } from './import-client';

export const dynamic = 'force-dynamic';

export default async function ImportPage() {
  await requireOwner();
  return <ImportClient initialBatches={await listImports()} />;
}
