// Off-site request guard (SPEC C-2; PR #42 CI). MediaPipe Tasks Vision (1.2.3) creates a usage logger
// for every task that, once a minute, POSTs usage counters (task type, running mode, timing) to
// https://odml.pa.googleapis.com/v1/log with the page's global `fetch`; it has no option to turn it
// off. The built page's content security policy blocks that request, but `npm run dev` and the
// research pages (`extract`, `goniometry`) have no policy. This guard makes `fetch` refuse any URL on
// another site before the pose model loads, so the logger fails on its first send and stops (it
// clears its timer on a failed send), with no request made. The app itself never fetches off-site:
// config, model and wasm are its own static files (C-2).

let installed = false;

/** True for this site's own URLs, and for in-memory `blob:` and `data:` URLs. */
export function isOnSite(url: string, pageHref: string): boolean {
  let u: URL;
  try {
    u = new URL(url, pageHref);
  } catch {
    return false;
  }
  if (u.protocol === 'blob:' || u.protocol === 'data:') return true;
  return u.origin === new URL(pageHref).origin;
}

/** Wraps `fetch` so a request to another site is refused without being sent. Idempotent. */
export function blockOffSiteFetch(scope: { fetch?: typeof fetch; location?: { href: string } } = globalThis): void {
  if (installed || typeof scope.fetch !== 'function' || !scope.location) return;
  installed = true;
  const original = scope.fetch.bind(scope);
  const page = scope.location;
  scope.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!isOnSite(url, page.href)) {
      return Promise.reject(new TypeError(`Refused a request to another site (${new URL(url, page.href).origin}): this app sends nothing off the device.`));
    }
    return original(input, init);
  };
}

/** For tests only. */
export function resetOffSiteGuardForTests(): void {
  installed = false;
}
