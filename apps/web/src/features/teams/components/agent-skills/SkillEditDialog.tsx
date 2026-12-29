import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  type AgentSkill,
  type SkillLibrary,
  type SkillPatch,
  getSkillMarkdown,
  getSkillReferenceContent,
} from '@/lib/api/endpoints/agentSkills';
import { qk } from '@/services/queryKeys';
import { cn } from '@/lib/utils';
import LoadFailed from '@/components/common/page/LoadFailed';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  useSkillQuery,
  useUpdateSkill,
  useUpdateSkillReference,
  useAddSkillReference,
  useDeleteSkillReference,
} from '@/services/agentSkills.service';
import { SkillFileList, type SkillFileEntry } from './SkillFileList';
import SkillWorkspaceName from './SkillWorkspaceName';
import { useTranslations } from 'next-intl';

// The key used for the SKILL.md file in the explorer and the drafts map. Reference
// files use their own relative path.
const SKILL_MD = 'SKILL.md';

// Fullscreen editor for a skill. The left pane lists the skill's files (SKILL.md
// plus references) and its name/description; the right pane is a raw markdown editor
// for the selected file. Each file's content is loaded on demand from the object
// store and cached; edits are held per file until Save writes them all.
export function SkillEditDialog({
  library,
  skill: initialSkill,
  canEdit,
  onClose,
}: {
  library: SkillLibrary;
  skill: AgentSkill;
  canEdit: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('teams.skills');
  const tCommon = useTranslations('common');
  const skillId = initialSkill.id;
  // Read the skill back so the file explorer reflects add/delete immediately; fall
  // back to the snapshot the row passed in until it lands.
  const skill = useSkillQuery(library, skillId).data ?? initialSkill;

  // Untouched fields follow refetches so saving a file cannot undo another editor's rename.
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [descriptionDraft, setDescriptionDraft] = useState<string | null>(null);
  const name = nameDraft ?? skill.name;
  const description = descriptionDraft ?? skill.description;
  const [selected, setSelected] = useState<string>(SKILL_MD);
  // Edited content per file path; a key present here is unsaved.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const update = useUpdateSkill(library);
  const updateRef = useUpdateSkillReference(library);
  const addRef = useAddSkillReference(library);
  const deleteRef = useDeleteSkillReference(library);

  // The selected file's saved content, cached per file by React Query.
  const contentQuery = useQuery({
    queryKey: [...qk.agentSkills(library), skillId, 'file', selected],
    queryFn: () =>
      selected === SKILL_MD
        ? getSkillMarkdown(library, skillId).then((r) => r.markdown)
        : getSkillReferenceContent(library, skillId, selected).then((r) => r.content),
  });

  const draft = drafts[selected];
  const content = draft ?? contentQuery.data ?? '';
  const loading = draft === undefined && contentQuery.isPending;

  const files: SkillFileEntry[] = [
    { path: SKILL_MD, label: SKILL_MD, size: null, deletable: false },
    ...skill.files.map((f) => ({ path: f.path, label: f.path, size: f.size, deletable: true })),
  ];

  const dirtyPaths = new Set(Object.keys(drafts));
  const patch: SkillPatch = {};
  if (nameDraft !== null && name.trim() !== skill.name) patch.name = name.trim();
  if (descriptionDraft !== null && description.trim() !== skill.description)
    patch.description = description.trim();
  if (SKILL_MD in drafts) patch.markdown = drafts[SKILL_MD];
  const hasPatch = Object.keys(patch).length > 0;
  const dirty = hasPatch || dirtyPaths.size > 0;

  function edit(value: string) {
    setDrafts((d) => ({ ...d, [selected]: value }));
  }

  async function onAddFile(file: File) {
    const updated = await addRef.mutateAsync({ id: skillId, file });
    const added = updated.files.find((f) => !skill.files.some((s) => s.path === f.path));
    if (added) setSelected(added.path);
  }

  async function onDeleteFile(path: string) {
    await deleteRef.mutateAsync({ id: skillId, path });
    setDrafts((d) => {
      const { [path]: _removed, ...rest } = d;
      return rest;
    });
    if (selected === path) setSelected(SKILL_MD);
  }

  // Persists the metadata and SKILL.md in one call, then each edited reference.
  async function save() {
    setBusy(true);
    try {
      if (hasPatch) await update.mutateAsync({ id: skillId, patch });
      for (const [path, value] of Object.entries(drafts)) {
        if (path === SKILL_MD) continue;
        await updateRef.mutateAsync({ id: skillId, path, content: value });
      }
      onClose();
    } catch {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t('skill')}
      scope={
        skill.workspaceId != null ? (
          <SkillWorkspaceName workspaceId={skill.workspaceId} />
        ) : undefined
      }
      onClose={onClose}
      fullscreen
      flush
      footer={
        canEdit && (
          <Button
            onClick={save}
            disabled={
              busy || addRef.isPending || deleteRef.isPending || !dirty || name.trim() === ''
            }
          >
            {busy ? tCommon('saving') : tCommon('save')}
          </Button>
        )
      }
    >
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,19rem)_1fr]">
        <aside className="flex min-h-0 flex-col gap-5 overflow-y-auto border-e border-border/60 px-6 py-5">
          <div className="space-y-1.5">
            <Label>{tCommon('name')}</Label>
            {canEdit ? (
              <Input
                value={name}
                onChange={(e) =>
                  setNameDraft(e.target.value === skill.name ? null : e.target.value)
                }
                disabled={busy}
              />
            ) : (
              <p dir="auto" className="text-sm break-words">
                {name}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>{t('description')}</Label>
            {canEdit ? (
              <Input
                value={description}
                onChange={(e) =>
                  setDescriptionDraft(e.target.value === skill.description ? null : e.target.value)
                }
                placeholder={t('descriptionPlaceholder')}
                disabled={busy}
              />
            ) : (
              <p dir="auto" className="text-sm break-words">
                {description || t('noDescription')}
              </p>
            )}
          </div>
          <SkillFileList
            files={files}
            selected={selected}
            dirtyPaths={dirtyPaths}
            canEdit={canEdit && !busy}
            onSelect={setSelected}
            onDelete={onDeleteFile}
            onAddFile={onAddFile}
          />
        </aside>

        <section className="grid min-h-0 grid-rows-[auto_1fr]">
          <div className="flex items-center gap-2 border-b border-border/60 px-6 py-2.5">
            <span className="font-mono text-xs text-foreground">{selected}</span>
            {dirtyPaths.has(selected) && (
              <span className="text-[11px] text-muted-foreground">· {t('unsaved')}</span>
            )}
          </div>
          {draft === undefined && contentQuery.isError ? (
            <LoadFailed onRetry={() => void contentQuery.refetch()} />
          ) : (
            <textarea
              value={content}
              onChange={(e) => edit(e.target.value)}
              readOnly={!canEdit}
              disabled={busy || loading}
              spellCheck={false}
              placeholder={loading ? tCommon('loading') : ''}
              className={cn(
                'h-full w-full resize-none bg-transparent px-6 py-4 focus-visible:ring-ring/40',
                'font-mono text-xs leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-inset',
              )}
            />
          )}
        </section>
      </div>
    </Modal>
  );
}
