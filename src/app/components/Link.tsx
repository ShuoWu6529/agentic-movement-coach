import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { formatRoute, type Route } from '../router';

/** A link to a route: a plain `#` anchor, so it works without script handling and opens in a new tab. */
export function Link({ to, children, ...rest }: { to: Route; children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  return (
    <a href={formatRoute(to)} {...rest}>
      {children}
    </a>
  );
}
