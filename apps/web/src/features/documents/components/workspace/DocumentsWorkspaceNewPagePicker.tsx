'use client';

import { useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import TeamMark from '@/components/common/TeamMark';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList,
} from '@/components/ui/command';
import { matchWords } from '@/utils/filterFields';
import DocumentsWorkspaceNewPageItem from './DocumentsWorkspaceNewPageItem';
import DocumentsWorkspaceProjectItem from './DocumentsWorkspaceProjectItem';

const RECENT_LIMIT = 5;

// The projects a new page can go to: the recently opened ones first, then the rest by team.
// The footer switches the same list between a page and a Markdown file. The page is blank or
// named `title`.
export default function DocumentsWorkspaceNewPagePicker({
  creatable,
  recent,
  title,
  startUploading = false,
  onPicked,
  onUpload,
}: {
  creatable: Project[];
  recent: number[];
  title?: string;
  startUploading?: boolean;
  onPicked: () => void;
  onUpload: (project: Project) => void;
}) {
  const t = useTranslations('documents');
  const [uploading, setUploading] = useState(startUploading);
  // Visits from other tabs reorder the list; it keeps the order it opened with, so a row does not
  // move under the pointer.
  const [opened] = useState(recent);
  const recentProjects = opened
    .flatMap((id) => creatable.find((project) => project.id === id) ?? [])
    .slice(0, RECENT_LIMIT);
  const teams = new Map<number, Project[]>();
  for (const project of creatable) {
    if (recentProjects.includes(project)) continue;
    teams.set(project.teamId, [...(teams.get(project.teamId) ?? []), project]);
  }
  const item = (project: Project) =>
    uploading ? (
      <DocumentsWorkspaceProjectItem
        key={project.id}
        project={project}
        onSelect={() => onUpload(project)}
      />
    ) : (
      <DocumentsWorkspaceNewPageItem
        key={project.id}
        project={project}
        title={title}
        onPicked={onPicked}
      />
    );

  // The footer stays outside Command, whose Enter would pick the highlighted project instead.
  return (
    <>
      <Command filter={matchWords}>
        <div className="px-3 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">
          {uploading ? t('workspace.uploadTo') : t('workspace.newPageIn')}
        </div>
        <CommandInput placeholder={t('workspace.searchProjects')} />
        <CommandList className="max-h-[min(360px,50vh)]">
          <CommandEmpty>{t('workspace.noProjectsFound')}</CommandEmpty>
          {recentProjects.length > 0 && (
            <CommandGroup heading={t('home.recent')}>{recentProjects.map(item)}</CommandGroup>
          )}
          {[...teams.values()].map((team) => (
            <CommandGroup
              key={team[0].teamId}
              heading={
                <span className="flex items-center gap-1.5">
                  <TeamMark name={team[0].teamName} small />
                  <span className="min-w-0 truncate" dir="auto">
                    {team[0].teamName}
                  </span>
                </span>
              }
            >
              {team.map(item)}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
      <div className="border-t p-1">
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start gap-2 font-normal text-muted-foreground"
          onClick={() => setUploading(!uploading)}
        >
          {uploading ? <Plus /> : <Upload />}
          {uploading ? t('newDocument') : t('uploadMarkdown')}
        </Button>
      </div>
    </>
  );
}
