#!/usr/bin/env node
// freeze (R-E9, PLANS.md §7, M7): the threshold freeze lock.
//
//   node scripts/freeze.mjs                  check (CI): public/config/targets.json agrees with
//                                            eval/freeze.lock.json, or claims no frozen version without one;
//                                            and, where the tag and commit are available, that they match.
//   node scripts/freeze.mjs --require-tag    also fail when the tag or the locked commit isn't available here
//   node scripts/freeze.mjs --write          write the lock for HEAD: a clean commit whose config has a
//                                            frozen configVersion. It prints the tag and commit commands;
//                                            it does not tag, commit or push anything itself.
//
// Nothing here touches the network.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { gitSha } from './lib/build-info.mjs';
import { importTs, ROOT } from './lib/core.mjs';
import { buildLock, CONFIG_PATH, freezeProblems, LOCK_PATH } from './lib/freeze.mjs';

function git(args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function readJson(text, what) {
  try {
    return JSON.parse(text);
  } catch (e) {
    console.error(`freeze: ${what} is not valid JSON: ${e.message}`);
    process.exit(1);
  }
}

async function loadConfig(text, what) {
  const [{ parseConfig }, { configHash }] = await Promise.all([importTs('src/core/config/load.ts'), importTs('src/core/config/hash.ts')]);
  const parsed = parseConfig(readJson(text, what));
  if (!parsed.ok) {
    console.error(`freeze: ${what} is invalid: ${parsed.problems.join('; ')}`);
    process.exit(1);
  }
  return { configVersion: parsed.config.configVersion, hash: await configHash(parsed.config) };
}

async function main() {
  const { values } = parseArgs({ options: { write: { type: 'boolean' }, 'require-tag': { type: 'boolean' } } });
  const configPath = join(ROOT, CONFIG_PATH);
  const lockPath = join(ROOT, LOCK_PATH);
  const { configVersion, hash } = await loadConfig(readFileSync(configPath, 'utf8'), CONFIG_PATH);
  const existing = existsSync(lockPath) ? readJson(readFileSync(lockPath, 'utf8'), LOCK_PATH) : null;

  if (values.write) {
    const today = new Date().toISOString().slice(0, 10);
    const r = buildLock({ configVersion, hash, sha: gitSha(ROOT), existing, today });
    if (!r.ok) {
      console.error('freeze: no lock written:');
      for (const p of r.problems) console.error(`  ${p}`);
      process.exit(1);
    }
    writeFileSync(lockPath, `${JSON.stringify(r.lock, null, 2)}\n`);
    console.log(`freeze: wrote ${LOCK_PATH} for ${configVersion} (config ${hash.slice(0, 12)}…, commit ${r.lock.gitSha}).`);
    console.log('Next (eval/README.md, "Freezing the config"):');
    console.log(`  git tag -a ${r.lock.tag} ${r.lock.gitSha} -m "Frozen thresholds ${configVersion} (R-E9)"`);
    console.log(`  git add ${LOCK_PATH} && git commit -m "Freeze lock for ${configVersion}"`);
    console.log(`  test-split replays run in a worktree at the tag: git worktree add ../coach-frozen ${r.lock.tag}`);
    return;
  }

  const problems = freezeProblems({ configVersion, hash, lock: existing });
  const notes = [];
  if (existing && problems.length === 0) {
    const tagged = git(['rev-parse', '-q', '--verify', `refs/tags/${existing.tag}^{commit}`]);
    if (tagged === null) notes.push(`tag ${existing.tag} is not in this clone`);
    else if (!tagged.startsWith(existing.gitSha)) problems.push(`tag ${existing.tag} points to ${tagged.slice(0, 12)}, not the locked commit ${existing.gitSha}`);
    const atLock = git(['show', `${existing.gitSha}:${CONFIG_PATH}`]);
    if (atLock === null) notes.push(`commit ${existing.gitSha} is not in this clone`);
    else {
      const locked = await loadConfig(atLock, `${CONFIG_PATH} at ${existing.gitSha}`);
      if (locked.hash !== existing.configHash) problems.push(`${CONFIG_PATH} at the locked commit ${existing.gitSha} does not have the locked hash`);
    }
    if (values['require-tag'] && notes.length) problems.push(...notes.map((n) => `${n} (--require-tag)`));
  }
  if (problems.length) {
    console.error('freeze: the config and the freeze lock disagree:');
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  if (!existing) console.log(`freeze: not frozen yet (${CONFIG_PATH} is ${configVersion}, no lock).`);
  else {
    console.log(`freeze: ${CONFIG_PATH} matches the lock (${existing.configVersion}, commit ${existing.gitSha}, tag ${existing.tag}).`);
    for (const n of notes) console.log(`  not checked: ${n} (a shallow CI checkout has neither; run with --require-tag in a full clone)`);
  }
}

await main();
