import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Personal',
  // The dashboard must never end up in a search index.
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh">{children}</div>;
}
