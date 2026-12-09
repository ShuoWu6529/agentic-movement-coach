import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { installCanvasStub } from './fakes';

// jsdom has no canvas: give every canvas a context that records drawing calls.
beforeEach(() => {
  if (typeof HTMLCanvasElement !== 'undefined') installCanvasStub();
  // Every test starts on Home (SPEC R-W1): the address is the app's route.
  if (typeof window !== 'undefined') window.history.replaceState(null, '', '/');
  // Nothing saved on this computer from an earlier test (SPEC R-W9).
  if (typeof localStorage !== 'undefined') localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
