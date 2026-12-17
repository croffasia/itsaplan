'use client';

import { useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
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
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentsWorkspaceNewPageItem from './DocumentsWorkspaceNewPageItem';
import DocumentsWorkspaceSpaceItem from './DocumentsWorkspaceSpaceItem';

const RECENT_LIMIT = 5;

// The spaces a new page can go to: the recently opened ones first, then the workspace's own
// pages, then each team's own pages and projects. The footer switches the same list between a
// page and a Markdown file. The page is blank or named `title`.
export default function DocumentsWorkspaceNewPagePicker({
  creatable,
  recent,
  title,
  startUploading = false,
  onPicked,
  onUpload,
}: {
  creatable: WorkspaceDocumentsSpace[];
  recent: string[];
  title?: string;
  startUploading?: boolean;
  onPicked: () => void;
  onUpload: (space: WorkspaceDocumentsSpace) => void;
}) {
  const t = useTranslations('documents');
  const [uploading, setUploading] = useState(startUploading);
  // Visits from other tabs reorder the list; it keeps the order it opened with, so a row does not
  // move under the pointer.
  const [opened] = useState(recent);
  const recentSpaces = opened
    .flatMap((key) => creatable.find((space) => space.key === key) ?? [])
    .slice(0, RECENT_LIMIT);
  const rest = creatable.filter((space) => !recentSpaces.includes(space));
  const teams = new Map<number, WorkspaceDocumentsSpace[]>();
  for (const space of rest) {
    if (space.teamId === null) continue;
    teams.set(space.teamId, [...(teams.get(space.teamId) ?? []), space]);
  }
  const item = (space: WorkspaceDocumentsSpace) =>
    uploading ? (
      <DocumentsWorkspaceSpaceItem key={space.key} space={space} onSelect={() => onUpload(space)} />
    ) : (
      <DocumentsWorkspaceNewPageItem
        key={space.key}
        space={space}
        title={title}
        onPicked={onPicked}
      />
    );
  const own = rest.filter((space) => space.teamId === null);

  // The footer stays outside Command, whose Enter would pick the highlighted space instead.
  return (
    <>
      <Command filter={matchWords}>
        <div className="px-3 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">
          {uploading ? t('workspace.uploadTo') : t('workspace.newPageIn')}
        </div>
        <CommandInput placeholder={t('workspace.searchSpaces')} />
        <CommandList className="max-h-[min(360px,50vh)]">
          <CommandEmpty>{t('workspace.noSpacesFound')}</CommandEmpty>
          {recentSpaces.length > 0 && (
            <CommandGroup heading={t('home.recent')}>{recentSpaces.map(item)}</CommandGroup>
          )}
          {own.length > 0 && <CommandGroup>{own.map(item)}</CommandGroup>}
          {[...teams.values()].map((team) => (
            <CommandGroup
              key={team[0].teamId}
              heading={
                <span className="flex items-center gap-1.5">
                  <TeamMark name={team[0].teamName ?? ''} image={team[0].teamImage} small />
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
