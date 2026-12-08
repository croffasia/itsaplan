'use client';

import type { ToolSourceEntry } from '@/features/teams/types/toolSource';
import { useToolSources as useCoreToolSources } from '@/ce';
import proEdition from '../proEdition';
import HttpToolCreateButton from './HttpToolCreateButton';
import HttpToolEditor from './HttpToolEditor';

const HTTP_SOURCE: ToolSourceEntry = {
  kind: 'source',
  key: 'http',
  CreateButton: HttpToolCreateButton,
  Editor: HttpToolEditor,
};

export default function useToolSources(): ToolSourceEntry[] {
  const core = useCoreToolSources();
  return proEdition ? [HTTP_SOURCE] : core;
}
