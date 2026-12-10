import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { Board } from '@/lib/api/endpoints/boards';
import { useCreateBoard, useUpdateBoard } from '@/services/boards.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { boardPath } from '@/utils/paths';
import type { WorkItemsView } from '@/utils/viewTypes';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import BoardChoiceMenu from './BoardChoiceMenu';
import BoardDialogOptions from './BoardDialogOptions';
import BoardSourcesPicker, { type BoardSources } from './BoardSourcesPicker';

// Creates a board, or changes the name, the teams and projects and who sees `board`. A board
// holds the projects of one workspace. It is private unless its workspace's owner or an admin
// shares it; a board they make private becomes theirs.
export default function BoardDialog({ board, onClose }: { board?: Board; onClose: () => void }) {
  const t = useTranslations('workItems.boards');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const nameRef = useRef<HTMLInputElement>(null);
  const teams = useTeamsQuery().data ?? [];
  const workspaces = (useWorkspacesQuery().data ?? []).filter(
    (w) => !w.locked && teams.some((team) => team.workspaceId === w.id),
  );
  const [name, setName] = useState(board?.name ?? '');
  const [pickedWorkspaceId, setPickedWorkspaceId] = useState<number | null>(null);
  const workspaceId = board?.workspaceId ?? pickedWorkspaceId ?? workspaces[0]?.id ?? null;
  const workspace = workspaces.find((w) => w.id === workspaceId);
  const [sources, setSources] = useState<BoardSources>({
    teamIds: board?.teamIds ?? [],
    projectIds: board?.projectIds ?? [],
  });
  const [layout, setLayout] = useState<WorkItemsView>('kanban');
  const [shared, setShared] = useState(board ? !board.isPrivate : false);
  const createBoard = useCreateBoard();
  const updateBoard = useUpdateBoard();
  const busy = createBoard.isPending || updateBoard.isPending;
  const ready =
    !!name.trim() && workspaceId != null && sources.teamIds.length + sources.projectIds.length > 0;

  async function save() {
    const input = { name: name.trim(), ...sources };
    if (board) {
      const access = shared === board.isPrivate ? { isPrivate: !shared } : {};
      await updateBoard.mutateAsync({ id: board.id, patch: { ...input, ...access } });
      toast.success(t('saved'));
    } else {
      const created = await createBoard.mutateAsync({
        ...input,
        display: { layout },
        isPrivate: !shared,
      });
      toast.success(t('created'));
      router.push(boardPath(created.id));
    }
    onClose();
  }

  return (
    <Modal
      title={board ? t('settings') : t('newBoard')}
      scope={
        !board &&
        workspace &&
        workspaces.length > 1 && (
          <BoardChoiceMenu
            value={String(workspace.id)}
            options={workspaces.map((w) => ({ value: String(w.id), label: w.name }))}
            onChange={(id) => {
              setPickedWorkspaceId(Number(id));
              setSources({ teamIds: [], projectIds: [] });
            }}
          >
            <button type="button" title={t('workspace')} className="flex items-center gap-1">
              <span dir="auto">{workspace.name}</span>
              <ChevronDown className="size-3.5" />
            </button>
          </BoardChoiceMenu>
        )
      }
      onClose={onClose}
      // The workspace menu comes before the name in the DOM, so the name has to claim the
      // focus itself.
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        nameRef.current?.focus();
      }}
      className="sm:max-w-[520px]"
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor="board-name">{t('name')}</Label>
          <Input
            id="board-name"
            ref={nameRef}
            value={name}
            placeholder={t('namePlaceholder')}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        {workspaceId != null && (
          <div className="space-y-2">
            <Label>{t('sources')}</Label>
            <BoardSourcesPicker
              key={workspaceId}
              workspaceId={workspaceId}
              value={sources}
              onChange={setSources}
            />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <BoardDialogOptions
            layout={board ? null : layout}
            onLayoutChange={setLayout}
            shared={workspace?.role != null ? shared : null}
            onSharedChange={setShared}
          />
          <div className="ms-auto flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              {tCommon('cancel')}
            </Button>
            <Button disabled={!ready || busy} onClick={() => void save()}>
              {board ? tCommon('save') : t('create')}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
