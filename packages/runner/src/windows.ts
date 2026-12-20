import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';

// npm, pnpm and yarn install a CLI on Windows as a .cmd shim. Node starts a .cmd only
// through cmd.exe, which cannot pass a newline inside an argument, and a preset passes the
// system prompt as one. The runner therefore starts what the shim starts: the CLI's own
// executable, or the interpreter the CLI's script names, with the script.
export function resolveCommand(
  bin: string,
  args: string[],
  env: Record<string, string | undefined>,
  platform: NodeJS.Platform = process.platform,
): [string, string[]] {
  if (platform !== 'win32') return [bin, args];
  // A bare name would be looked up in the working directory first, and the agent writes there.
  const found = findOnPath(bin, env);
  if (!found) throw new Error(`${bin} is not on PATH.`);
  const ext = extname(found).toLowerCase();
  if (ext !== '.cmd' && ext !== '.bat') return [found, args];
  const target = shimTarget(found);
  if (!target) {
    throw new Error(
      `${found} is a ${ext} script that only cmd.exe can start. Install the CLI's own executable, or run the runner in WSL.`,
    );
  }
  if (['.exe', '.com'].includes(extname(target).toLowerCase())) return [target, args];
  const { prog, progArgs } = interpreterOf(target);
  const scriptArgs = [...progArgs, target, ...args];
  // Every shim prefers the interpreter next to it, as npm installs one beside its own.
  const local = join(dirname(found), `${prog}.exe`);
  if (existsSync(local)) return [local, scriptArgs];
  return resolveCommand(prog, scriptArgs, env, platform);
}

// Node gives the child the first of the case variants of a name in sorted order, so the
// lookup reads that one too.
function envValue(env: Record<string, string | undefined>, name: string): string | undefined {
  const key = Object.keys(env)
    .filter((candidate) => candidate.toUpperCase() === name)
    .sort()[0];
  return key === undefined ? undefined : env[key];
}

function findOnPath(bin: string, env: Record<string, string | undefined>): string | null {
  const exts = (envValue(env, 'PATHEXT') ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
  const names = extname(bin) ? [bin] : exts.map((ext) => bin + ext.toLowerCase());
  const dirs = (envValue(env, 'PATH') ?? '').split(';').map((dir) => dir.replace(/"/g, ''));
  for (const dir of dirs.filter(Boolean)) {
    for (const name of names) {
      const path = join(dir, name);
      if (existsSync(path)) return path;
    }
  }
  return null;
}

// Every shim names the CLI's file last, relative to the shim's folder: npm writes
// `"%dp0%\node_modules\pkg\cli.js" %*`, pnpm and yarn `"%~dp0\..\pkg\cli.js" %*`.
function shimTarget(shim: string): string | null {
  const text = readFileSync(shim, 'utf8');
  const target = [...text.matchAll(/"%~?dp0%?\\([^"]+)"/g)].at(-1)?.[1];
  return target ? join(dirname(shim), target.replace(/\\/g, '/')) : null;
}

// The shebang, read the way the shims read it when they are written: `#!/usr/bin/env node`,
// `#!/usr/bin/env -S bun --flag`, `#!/usr/local/bin/node`. A script without one is a node
// script.
function interpreterOf(script: string): { prog: string; progArgs: string[] } {
  const firstLine = readFileSync(script, 'utf8').split(/\r?\n/, 1)[0] ?? '';
  const shebang = firstLine.match(/^#!\s*(?:\/usr\/bin\/env(?:\s+-S)?\s+)?(\S+)(.*)$/);
  if (!shebang) return { prog: 'node', progArgs: [] };
  return {
    prog: basename(shebang[1] ?? 'node'),
    progArgs: (shebang[2] ?? '').split(/\s+/).filter(Boolean),
  };
}
