import { beforeEach, describe, expect, it, vi } from 'vitest';
import { blockOffSiteFetch, isOnSite, resetOffSiteGuardForTests } from './offSiteGuard';

const PAGE = 'http://localhost:4179/coach/index.html';

describe('off-site request guard (C-2)', () => {
  beforeEach(() => resetOffSiteGuardForTests());

  it("tells this site's own URLs and in-memory URLs from other sites", () => {
    expect(isOnSite('config/targets.json', PAGE)).toBe(true);
    expect(isOnSite('/coach/models/pose_landmarker_full.task', PAGE)).toBe(true);
    expect(isOnSite('http://localhost:4179/wasm/x.wasm', PAGE)).toBe(true);
    expect(isOnSite('blob:http://localhost:4179/0f1e', PAGE)).toBe(true);
    expect(isOnSite('data:application/octet-stream;base64,AA==', PAGE)).toBe(true);
    expect(isOnSite('https://odml.pa.googleapis.com/v1/log', PAGE)).toBe(false);
    expect(isOnSite('http://localhost:5173/x', PAGE)).toBe(false); // another port is another site
  });

  it("refuses MediaPipe's usage log without sending it, and passes the app's own requests through", async () => {
    const original = vi.fn(async () => new Response('ok'));
    const scope = { fetch: original as unknown as typeof fetch, location: { href: PAGE } };
    blockOffSiteFetch(scope);
    await expect(scope.fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST', body: 'x' })).rejects.toThrow(/another site/);
    await expect(scope.fetch(new URL('https://example.org/a'))).rejects.toThrow(/another site/);
    await expect(scope.fetch(new Request('https://example.org/b'))).rejects.toThrow(/another site/);
    expect(original).not.toHaveBeenCalled();
    await scope.fetch('config/targets.json', { cache: 'no-store' });
    expect(original).toHaveBeenCalledWith('config/targets.json', { cache: 'no-store' });
  });

  it('installs once', () => {
    const scope = { fetch: vi.fn() as unknown as typeof fetch, location: { href: PAGE } };
    blockOffSiteFetch(scope);
    const wrapped = scope.fetch;
    blockOffSiteFetch(scope);
    expect(scope.fetch).toBe(wrapped);
  });
});
