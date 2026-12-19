const NONE: readonly string[] = [];

// The god mode sections the instance turns off, by slug, the blocks of a section as
// '<section>.<block>' ('general.agents'), and 'updates', the check for a newer release.
// A self-hosted instance turns none off. The hosted build names its own, undefined until it
// knows them, and its api refuses their routes (setGodSectionsOff).
export default function useGodSectionsOff(): readonly string[] | undefined {
  return NONE;
}
