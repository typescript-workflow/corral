'use client';

import type { ReactElement } from 'react';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface NavLink {
  href: string;
  label: string;
  exact?: boolean;
}

const links: NavLink[] = [
  { href: '/', label: 'Dashboard', exact: true },
  { href: '/workflows', label: 'Workflows' },
  { href: '/workflows?status=failed', label: 'Failures' },
];

function isActive(pathname: string, link: NavLink): boolean {
  if (link.exact) {
    return pathname === link.href;
  }
  return pathname === link.href || pathname.startsWith(`${link.href}/`);
}

export function NavLinks(): ReactElement {
  const pathname = usePathname();

  return (
    <>
      {links.map((link) => {
        const active = isActive(pathname ?? '/', link);
        return (
          <Link key={link.href} href={link.href} className={active ? 'active' : undefined}>
            {link.label}
          </Link>
        );
      })}
    </>
  );
}
