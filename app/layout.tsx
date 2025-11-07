import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';

import './globals.css';
import { NavLinks } from '@/app/ui/components/NavLinks';

export const metadata: Metadata = {
  title: 'Corral · Durabull Operations Dashboard',
  description: 'Unified Durabull workflow observability and control plane.',
};

function resolveBaseUrl(): string | null {
  const hdrs = headers();
  const forwardedProto = hdrs.get('x-forwarded-proto');
  const forwardedHost = hdrs.get('x-forwarded-host');
  if (forwardedProto && forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  const host = hdrs.get('host');
  if (!host) {
    return null;
  }
  return `https://${host}`;
}

export default function RootLayout({ children }: { children: React.ReactNode }): JSX.Element {
  const baseUrl = resolveBaseUrl();

  return (
    <html lang="en">
      <body>
        <div className="app-shell">
          <aside className="app-sidebar">
            <Link href="/">
              <h1>Corral</h1>
            </Link>
            <p className="section-description" style={{ marginTop: '0.5rem' }}>
              Durabull observability, workflow analytics, and operator tooling in one deployable app.
            </p>
            {baseUrl ? (
              <p className="section-description" style={{ fontSize: '0.75rem', marginTop: '1rem' }}>
                Base URL: <strong>{baseUrl}</strong>
              </p>
            ) : null}
            <nav className="app-nav">
              <NavLinks />
            </nav>
          </aside>
          <main className="app-content">{children}</main>
        </div>
      </body>
    </html>
  );
}
