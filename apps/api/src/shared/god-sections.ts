import { HttpError } from './lib';

// The god mode sections a build turns off, by slug ('storage'), the blocks of a section, as
// '<section>.<block>' ('general.agents'), and 'updates', the check for a newer release, for a
// build that updates its instances itself. A block is off with its section. The list is read
// on every request, so one image serves instances that turn off different sections. Nothing
// is off by default.
let off: ReadonlySet<string> = new Set();

export function setGodSectionsOff(names: Iterable<string> = []): void {
  off = new Set(names);
}

export function godSectionsOff(): string[] {
  return [...off];
}

function godSectionOff(name: string): boolean {
  return off.has(name) || off.has(name.split('.')[0]!);
}

// A route several sections read stays open while one of them is on.
export function assertGodSectionOn(...names: string[]): void {
  if (names.every(godSectionOff)) {
    throw new HttpError(403, 'This part of god mode is off on this instance', 'GOD_SECTION_OFF');
  }
}
