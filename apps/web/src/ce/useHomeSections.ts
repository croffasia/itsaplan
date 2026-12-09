'use client';

import type { HomeSection, HomeSections } from '@/utils/homeSections';

// A self-hosted instance lists the core's places under Home: the inbox of all projects. The
// hosted build can return them with places of its own.
export default function useHomeSections(core: HomeSection[]): HomeSections {
  return { sections: core, pending: false };
}
