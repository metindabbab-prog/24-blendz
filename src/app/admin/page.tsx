import { redirect } from 'next/navigation';
import { TIMEZONE } from '@/config/business';
import { AdminDashboard } from '@/components/admin/AdminDashboard';
import { getAdminSession } from '@/lib/api';
import { getLogoAsset } from '@/lib/brand-asset';
import { nowInZone } from '@/lib/time';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const session = await getAdminSession();
  if (!session) redirect('/admin/login');

  // "Today" is decided by the salon timezone, not by the barber's device clock.
  const today = nowInZone(TIMEZONE).date;

  return <AdminDashboard brand={getLogoAsset()} today={today} />;
}
