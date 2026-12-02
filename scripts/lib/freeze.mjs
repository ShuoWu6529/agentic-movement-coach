// The threshold freeze (R-E9, PLANS.md §7, M7): what a freeze lock must say, and whether the committed
// config and lock agree. Pure functions; scripts/freeze.mjs reads git and the files and calls these.
//
// The lock names the commit that holds the frozen config (commit A, tagged). It is committed afterwards
// (commit B), so it can never name the commit it is in. Test-split replays therefore run in a clean
// worktree at the tag, and score.py runs from any later commit with the lock (eval/README.md).

export const LOCK_PATH = 'eval/freeze.lock.json';
export const CONFIG_PATH = 'public/config/targets.json';

const FROZEN = /^\d+\.\d+\.\d+-frozen$/;
const SHA12 = /^[0-9a-f]{12}$/;
const HASH = /^[0-9a-f]{64}$/;
const LOCK_KEYS = ['schemaVersion', 'configVersion', 'configHash', 'gitSha', 'tag', 'frozenAt'];

/** A frozen configVersion looks like "1.0.0-frozen". */
export const isFrozenVersion = (v) => typeof v === 'string' && FROZEN.test(v);

/** The tag for a frozen config: "config-1.0.0-frozen". */
export const tagFor = (configVersion) => `config-${configVersion}`;

/** Shape problems, as eval/schemas/freeze-lock.schema.json states them (score.py checks the schema itself). */
export function lockShapeProblems(lock) {
  if (lock === null || typeof lock !== 'object' || Array.isArray(lock)) return ['the lock is not a JSON object'];
  const out = [];
  for (const k of Object.keys(lock)) if (!LOCK_KEYS.includes(k)) out.push(`unknown field "${k}"`);
  if (lock.schemaVersion !== 1) out.push('schemaVersion must be 1');
  if (!isFrozenVersion(lock.configVersion)) out.push(`configVersion "${lock.configVersion}" is not a frozen version (like 1.0.0-frozen)`);
  if (typeof lock.configHash !== 'string' || !HASH.test(lock.configHash)) out.push('configHash must be a 64-character sha256');
  if (typeof lock.gitSha !== 'string' || !SHA12.test(lock.gitSha)) out.push('gitSha must be a clean 12-character commit');
  if (typeof lock.tag !== 'string' || lock.tag.length === 0) out.push('tag is missing');
  else if (isFrozenVersion(lock.configVersion) && lock.tag !== tagFor(lock.configVersion)) out.push(`tag "${lock.tag}" should be "${tagFor(lock.configVersion)}"`);
  if (lock.frozenAt !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(lock.frozenAt)) out.push('frozenAt must be a date (YYYY-MM-DD)');
  return out;
}

/**
 * Whether the working config and the committed lock agree (the CI check).
 * @param {{ configVersion: string, hash: string, lock: object | null }} args
 */
export function freezeProblems({ configVersion, hash, lock }) {
  if (lock == null) {
    return isFrozenVersion(configVersion)
      ? [`${CONFIG_PATH} says configVersion ${configVersion}, but there is no ${LOCK_PATH}: a frozen config needs its lock (run npm run freeze -- --write)`]
      : [];
  }
  const shape = lockShapeProblems(lock);
  if (shape.length) return shape.map((p) => `${LOCK_PATH}: ${p}`);
  const out = [];
  if (configVersion !== lock.configVersion) out.push(`${CONFIG_PATH} configVersion ${configVersion} differs from the locked ${lock.configVersion}`);
  if (hash !== lock.configHash) {
    out.push(`${CONFIG_PATH} (hash ${hash.slice(0, 12)}…) differs from the frozen config (${lock.configHash.slice(0, 12)}…). Frozen thresholds must not change after the freeze (R-E9).`);
  }
  return out;
}

/**
 * The lock to write for a clean commit holding a frozen config, or why not.
 * @param {{ configVersion: string, hash: string, sha: string, existing: object | null, today: string }} args
 */
export function buildLock({ configVersion, hash, sha, existing, today }) {
  const problems = [];
  if (existing != null) {
    problems.push(`${LOCK_PATH} already exists (${existing.configVersion ?? '?'}, commit ${existing.gitSha ?? '?'}). A freeze is made once; re-freezing after the test split has been replayed or scored is not allowed (R-E9). Remove the lock by hand only if the test split has not been touched, and record why in PLANS.md.`);
  }
  if (!isFrozenVersion(configVersion)) problems.push(`configVersion is "${configVersion}"; set it to a frozen version such as 1.0.0-frozen and commit first`);
  if (sha.endsWith('-dirty')) problems.push('the working tree has uncommitted changes to tracked files; commit the frozen config first, so the lock names a clean commit');
  else if (!SHA12.test(sha)) problems.push(`no clean git commit to lock to (${sha})`);
  if (problems.length) return { ok: false, problems };
  const lock = { schemaVersion: 1, configVersion, configHash: hash, gitSha: sha, tag: tagFor(configVersion), frozenAt: today };
  return { ok: true, lock };
}

/**
 * Why `replay --split test` must not run here (R-E2, R-E9): test logs are made only after the freeze, in a
 * clean checkout of the locked commit with the locked config, so nobody sees test results before then.
 * @param {{ lock: object | null, sha: string, hash: string }} args
 */
export function testReplayProblems({ lock, sha, hash }) {
  if (lock == null) return [`no ${LOCK_PATH}: the test split is replayed only after the freeze, at the frozen commit (R-E9)`];
  const shape = lockShapeProblems(lock);
  if (shape.length) return shape.map((p) => `${LOCK_PATH}: ${p}`);
  const out = [];
  if (sha.endsWith('-dirty')) out.push(`this checkout has uncommitted changes (${sha}); replay the test split in a clean worktree at ${lock.tag}`);
  else if (sha !== lock.gitSha) out.push(`this checkout is at ${sha}, not the locked commit ${lock.gitSha}; replay the test split in a worktree at ${lock.tag} (eval/README.md)`);
  if (hash !== lock.configHash) out.push(`the config (hash ${hash.slice(0, 12)}…) is not the frozen config (${lock.configHash.slice(0, 12)}…)`);
  return out;
}
