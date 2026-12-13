'use client';

import type { Project } from '@/lib/api/endpoints/projects';
import { CommandItem } from '@/components/ui/command';
import { splitProjectRef } from '@/utils/paths';
import DocumentsProjectKey from '../DocumentsProjectKey';

// A project to pick in the new page picker, found by its name or key.
export default function DocumentsWorkspaceProjectItem({
  project,
  disabled,
  onSelect,
}: {
  project: Project;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <CommandItem
      value={project.ref}
      keywords={[project.name, splitProjectRef(project.ref).key]}
      disabled={disabled}
      onSelect={onSelect}
    >
      <span className="min-w-0 flex-1 truncate" dir="auto">
        {project.name}
      </span>
      <DocumentsProjectKey projectKey={project.ref} className="max-w-16" />
    </CommandItem>
  );
}
