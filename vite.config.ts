/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { appVersion, gitSha } from './scripts/lib/build-info.mjs';

// Every session log records the app version and git commit (PLANS.md §5, §7); the offline `replay`
// script records them the same way (scripts/lib/build-info.mjs).

// Content security policy for the built app (SPEC C-2, R-V1; PLANS.md §13.2): only this site's own
// files, no third-party requests. 'wasm-unsafe-eval' lets MediaPipe compile its wasm; blob: and data:
// cover object URLs (downloads now, the recorded video in V3) and canvas images. It is added to the
// build only: the dev server needs an inline React refresh script and its HMR websocket, which this
// policy would block. e2e/ runs on the build, so every Playwright test runs under it.
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "connect-src 'self'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
  };
}

// `base: './'` keeps every asset URL relative, so the build works from any static host or subpath (O-12).
// The dev server stays on localhost: v1 is webcam only (SPEC C-1), and localhost is a secure context for the camera.
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
    __GIT_SHA__: JSON.stringify(gitSha()),
  },
  plugins: [react(), contentSecurityPolicy()],
  server: { host: 'localhost' },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
    environmentOptions: { jsdom: { pretendToBeVisual: true } },
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
});
