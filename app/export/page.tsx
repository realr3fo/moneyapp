import { requireOwner } from '@/lib/auth/owner';
import { readExport } from '@/lib/export/actions';
import { exportRange } from '@/lib/export';
import { stockholmToday } from '@/lib/money/month';
import { ExportClient } from '../export-client';

export const dynamic = 'force-dynamic';

export default async function ExportPage() {
  await requireOwner();
  const range = exportRange('this-month', stockholmToday());
  return <ExportClient initialPayload={await readExport(range.start, range.end)} />;
}
