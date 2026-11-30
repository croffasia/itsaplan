import type { AllProjectsScopeKind } from '@/components/layout/utils/allProjectsScopes';

// The kinds of All projects scope, built from the core's: a self-hosted instance has the
// team's alone. The hosted build adds its own, such as a workspace's.
export default function useAllProjectsScopes(core: AllProjectsScopeKind[]): AllProjectsScopeKind[] {
  return core;
}
