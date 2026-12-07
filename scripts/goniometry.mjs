#!/usr/bin/env node
// goniometry (SPEC O-3, docs/recording-protocol.md §6): serves the video-goniometry page on this
// computer only (127.0.0.1) and prints its address. Open it in a browser, open a take's video from
// disk, and mark joint centres by hand to get `referenceAngles` entries for labels.json. The video is
// opened in the browser from a local file and never passes through this server.
//
//   npm run goniometry [-- --port N]

import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { ROOT } from './lib/core.mjs';

const { values } = parseArgs({ options: { port: { type: 'string', default: '5175' } } });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error('usage: goniometry [--port N]');
  process.exit(2);
}

const server = await createServer({
  root: ROOT,
  configFile: false,
  logLevel: 'error',
  cacheDir: join(ROOT, 'node_modules/.vite-goniometry'),
  server: { host: '127.0.0.1', port, strictPort: false, fs: { allow: [ROOT] }, open: false },
});
await server.listen();
console.log(`goniometry: open ${server.resolvedUrls.local[0]}scripts/goniometry/index.html (Ctrl+C to stop)`);
