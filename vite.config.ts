/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { appVersion, gitSha } from './scripts/lib/build-info.mjs';

// Every session log records the app version and git commit (PLANS.md §5, §7); the offline `replay`
// script records them the same way (scripts/lib/build-info.mjs).

// `base: './'` keeps every asset URL relative, so the build works from any static host or subpath (O-12).
// The dev server stays on localhost: v1 is webcam only (SPEC C-1), and localhost is a secure context for the camera.
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
    __GIT_SHA__: JSON.stringify(gitSha()),
  },
  plugins: [react()],
  server: { host: 'localhost' },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
    environmentOptions: { jsdom: { pretendToBeVisual: true } },
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
});
