#!/usr/bin/env node
//
// Starts the Firestore emulator, locating a JDK itself.
//
// Why this exists: the emulator is a Java process, and `JAVA_HOME` is not set on
// this machine. Setting it inline in an npm script (`JAVA_HOME=... firebase`)
// only works in POSIX shells — npm runs scripts through cmd.exe on Windows — so
// the variable is set in this process instead and plain `node` runs everywhere.

import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

const isWindows = process.platform === 'win32';

/** Directories that commonly hold a JDK on each platform. */
const CANDIDATE_HOMES = isWindows
  ? [
      process.env.JAVA_HOME,
      'C:\\Program Files\\Java',
      'C:\\Program Files\\Eclipse Adoptium',
      'C:\\Program Files\\Microsoft\\jdk',
      'C:\\Program Files\\Zulu',
      'C:\\Program Files\\BellSoft',
      'C:\\Program Files\\Android\\Android Studio\\jbr',
      `${process.env.LOCALAPPDATA}\\Programs\\Eclipse Adoptium`,
    ].filter(Boolean)
  : [
      process.env.JAVA_HOME,
      '/usr/lib/jvm',
      '/usr/local/opt/openjdk',
      '/opt/homebrew/opt/openjdk',
    ].filter(Boolean);

function findJavaHome() {
  const exe = isWindows ? 'java.exe' : 'java';

  for (const base of CANDIDATE_HOMES) {
    if (!base) continue;

    // The candidate may itself be a JDK home (…/jbr/bin/java.exe) …
    if (existsSync(path.join(base, 'bin', exe))) return base;

    // … or a directory containing several JDK homes.
    if (!existsSync(base)) continue;
    try {
      const entries = readdirSync(base, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const dir = path.join(base, entry.name);
        if (existsSync(path.join(dir, 'bin', exe))) return dir;
      }
    } catch {
      // Unreadable directory — try the next candidate.
    }
  }
  return null;
}

const javaHome = findJavaHome();

if (!javaHome && !process.env.JAVA_HOME) {
  // Not fatal: `java` may still be on PATH. The emulator will say so if not.
  console.warn(
    '[emulators] No JDK found in the usual locations and JAVA_HOME is unset.\n' +
      '            Falling back to `java` on PATH. If the emulator fails, install a\n' +
      '            JDK 11+ and set JAVA_HOME.',
  );
}

const env = { ...process.env };
if (javaHome) {
  env.JAVA_HOME = javaHome;
  env.PATH = `${path.join(javaHome, 'bin')}${path.delimiter}${env.PATH ?? ''}`;
  console.log(`[emulators] Using JDK at ${javaHome}`);
}

const args = ['firebase', 'emulators:start', '--only', 'firestore'];

const child = spawn('npx', args, {
  stdio: 'inherit',
  env,
  shell: isWindows, // npx is a .cmd shim on Windows.
});

child.on('exit', (code) => process.exit(code ?? 0));
child.on('error', (err) => {
  console.error('[emulators] Failed to launch the Firebase CLI:', err.message);
  process.exit(1);
});
