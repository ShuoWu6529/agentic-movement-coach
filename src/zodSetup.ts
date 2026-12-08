// Imported first by main.tsx, so it runs before any module that builds or parses a zod schema.
// The built page's content security policy has no 'unsafe-eval' (vite.config.ts). zod would otherwise
// probe for it with `new Function` on its first parse, which the policy blocks and reports as a
// violation; jitless gives the same validation results without the probe.
import { config } from 'zod';

config({ jitless: true });
