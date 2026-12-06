import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Exercises `scripts/checkpoint.sh` against a scratch repository with a local
 * bare remote standing in for `origin`.
 *
 * The seam is the script's effect on the remote, because that is what
 * `rollback.yml` depends on:
 *   - `gh-pages-backup` must hold the previously live site, so a bad deploy can
 *     be reverted
 *   - a checkpoint tag must exist, so source can be restored at that point
 *
 * It must also publish **nothing**. An earlier version called `gh release
 * create` with an archive of `dist/`, which leaked the OpenRouter API key and
 * failed intermittently in CI. A `gh` stub that always fails is placed first on
 * PATH, so any invocation is both detected and fatal.
 */

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const SCRIPT = path.join(REPO_ROOT, 'scripts', 'checkpoint.sh');

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      // Keep the scratch repo independent of the developer's global git config.
      GIT_CONFIG_GLOBAL: path.join(cwd, '.gitconfig-none'),
      GIT_CONFIG_SYSTEM: path.join(cwd, '.gitconfig-none'),
    },
  });
}

describe('scripts/checkpoint.sh', () => {
  let tmp: string;
  let work: string;
  let origin: string;
  let ghMarker: string;
  let binDir: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fintrack-ckpt-'));
    origin = path.join(tmp, 'origin.git');
    work = path.join(tmp, 'work');
    binDir = path.join(tmp, 'bin');
    ghMarker = path.join(tmp, 'gh-was-called');
    fs.mkdirSync(binDir);

    // A `gh` that records any invocation and fails. If the script reaches for
    // the GitHub CLI, the marker appears and the run fails.
    fs.writeFileSync(
      path.join(binDir, 'gh'),
      `#!/usr/bin/env bash\ntouch "${ghMarker.replace(/\\/g, '/')}"\nexit 1\n`,
    );
    fs.chmodSync(path.join(binDir, 'gh'), 0o755);

    // Bare remote with an existing gh-pages branch (the previously live site).
    git(tmp, 'init', '--bare', '--initial-branch=main', origin);
    git(tmp, 'init', '--initial-branch=main', work);
    git(work, 'config', 'user.email', 'test@example.com');
    git(work, 'config', 'user.name', 'Test');
    fs.writeFileSync(path.join(work, 'app.txt'), 'live site\n');
    git(work, 'add', '-A');
    git(work, 'commit', '-m', 'initial');
    git(work, 'remote', 'add', 'origin', origin);
    git(work, 'push', 'origin', 'main');

    // Seed gh-pages on the remote.
    fs.writeFileSync(path.join(work, 'app.txt'), 'previous live site\n');
    git(work, 'commit', '-am', 'previous site');
    git(work, 'push', 'origin', 'main:gh-pages');
    fs.writeFileSync(path.join(work, 'app.txt'), 'new site\n');
    git(work, 'commit', '-am', 'new site');
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  function runScript(): string {
    return execFileSync('bash', [SCRIPT], {
      cwd: work,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${binDir}${path.delimiter}${process.env.PATH}`,
        GIT_CONFIG_GLOBAL: path.join(work, '.gitconfig-none'),
        GIT_CONFIG_SYSTEM: path.join(work, '.gitconfig-none'),
      },
    });
  }

  /*
   * Explicit timeout on each case.
   *
   * The suite shells out to real `git` many times (init, commit, push, ls-remote
   * against a local bare remote). That comfortably exceeds Vitest's 5s default
   * when the whole suite runs in parallel on a loaded machine, which showed up
   * as intermittent TestTimeoutErrors that passed in isolation. The work is
   * genuine I/O, not a hang, so the budget is raised rather than the test cut.
   */
  const GIT_IO_TIMEOUT_MS = 30_000;

  it('backs up the previously live site so a bad deploy can be reverted', () => {
    runScript();

    const sha = (ref: string) =>
      git(tmp, 'ls-remote', origin, ref).trim().split(/\s+/)[0];

    const backupSha = sha('refs/heads/gh-pages-backup');
    expect(backupSha).toBeTruthy();
    // The backup must hold the *previous* site, which is what is on the remote
    // gh-pages at the time the script runs — not the new commit.
    expect(backupSha).toBe(sha('refs/heads/gh-pages'));
  }, GIT_IO_TIMEOUT_MS);

  it('creates and pushes a checkpoint tag on the source commit', () => {
    const out = runScript();

    const remoteTags = git(tmp, 'ls-remote', '--tags', origin);
    expect(remoteTags).toMatch(/refs\/tags\/checkpoint-\d{8}-\d{6}-[0-9a-f]+/);
    expect(out).toMatch(/checkpoint-\d{8}-\d{6}-[0-9a-f]+/);
  }, GIT_IO_TIMEOUT_MS);

  it('publishes nothing — no Release, no archive', () => {
    runScript();

    // The gh stub records and fails on any call.
    expect(fs.existsSync(ghMarker)).toBe(false);
  }, GIT_IO_TIMEOUT_MS);

  it('still succeeds when gh-pages does not exist yet', () => {
    // Must run inside the work repo: `git push` needs a repository, unlike
    // `git ls-remote <url>` which works from anywhere.
    git(work, 'push', origin, '--delete', 'gh-pages');

    expect(() => runScript()).not.toThrow();

    const remoteRefs = git(tmp, 'ls-remote', '--heads', origin);
    expect(remoteRefs).not.toContain('gh-pages-backup');
    expect(git(tmp, 'ls-remote', '--tags', origin)).toMatch(/checkpoint-/);
  }, GIT_IO_TIMEOUT_MS);
});
