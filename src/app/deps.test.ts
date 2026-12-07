import { describe, expect, it } from 'vitest';
import { requestedDelegate } from './deps';

describe('requestedDelegate (research URL switch for compare-live)', () => {
  it('asks for the CPU delegate only with ?delegate=cpu', () => {
    expect(requestedDelegate('?delegate=cpu')).toBe('CPU');
    expect(requestedDelegate('?x=1&delegate=cpu')).toBe('CPU');
  });

  it('leaves the usual choice (GPU, then CPU) otherwise', () => {
    for (const s of ['', '?delegate=gpu', '?delegate=CPU', '?delegate=', '?other=cpu']) expect(requestedDelegate(s)).toBeUndefined();
  });
});
