import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/api';
import { isAdminConfigured } from '@/lib/auth';
import { getLogoAsset } from '@/lib/brand-asset';
import { LoginForm } from '@/components/admin/LoginForm';
import { Wordmark } from '@/components/ui/Logo';

export const dynamic = 'force-dynamic';

export default async function AdminLoginPage() {
  if (await getAdminSession()) redirect('/admin');

  const logo = getLogoAsset();
  const configured = isAdminConfigured();

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-10 flex justify-center">
          <Wordmark brand={logo} size={46} />
        </div>

        <div className="panel-raised relative p-8">
          <h1 className="font-display t-subheading text-primary">Personal</h1>
          <p className="t-small mt-2 text-muted">Logga in för att se dagens bokningar.</p>

          {configured ? (
            <LoginForm />
          ) : (
            <div
              className="mt-6 border p-4 text-sm"
              style={{ borderColor: 'rgb(226 140 131 / 0.4)', background: 'rgb(226 140 131 / 0.08)' }}
            >
              <p className="font-display" style={{ color: 'var(--color-error)' }}>
                Adminkontot är inte konfigurerat
              </p>
              <p className="mt-2 leading-relaxed text-secondary">
                Sätt <code>ADMIN_EMAIL</code>, <code>ADMIN_PASSWORD_HASH</code> och{' '}
                <code>SESSION_SECRET</code> i miljövariablerna och starta om servern. Se README för
                hur du skapar hashen.
              </p>
            </div>
          )}
        </div>

        <p className="mt-8 text-center text-xs text-muted">
          <Link href="/" className="transition-colors hover:text-primary">
            ← Till webbplatsen
          </Link>
        </p>
      </div>
    </main>
  );
}
