import { useGodSectionsOff } from '@/cloud';

// Whether a god mode section ('storage') or a block of one ('general.agents') is on, or undefined
// until the instance knows which are off. A block is off with its section.
export function useGodSectionOn(): ((name: string) => boolean) | undefined {
  const off = useGodSectionsOff();
  return off && ((name) => !off.includes(name) && !off.includes(name.split('.')[0]!));
}
