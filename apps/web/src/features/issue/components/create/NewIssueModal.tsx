import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { type Editor } from '@tiptap/react';
import { MoreHorizontal } from 'lucide-react';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { IssueTemplate } from '@/lib/api/endpoints/issueTemplates';
import type { Project, ProjectDetail } from '@/lib/api/endpoints/projects';
import type { CycleRef, Issue, IssueFieldValueInput } from '@/lib/api/endpoints/issues';
import { assignableMembers, newIssueInput, type NewIssueDefaults } from '@/utils/project';
import { parseDate } from '@/utils/dates';
import { ISSUE_TITLE_MAX } from '@/utils/issueTitle';
import { cn } from '@/lib/utils';
import { viewerCan } from '@/utils/permissions';
import { useSession } from '@/lib/auth-client';
import { useCreateIssue, useSetFieldValue, useUpdateIssue } from '@/services/issues.service';
import { fieldDefsForType } from '@/utils/fieldDefs';
import { useFileDragZone } from '@/hooks/useFileDragZone';
import { useIsMobile } from '@/hooks/use-mobile';
import { useFilePaste } from '../../hooks/useFilePaste';
import { useNewIssueAttachments } from '../../hooks/useNewIssueAttachments';
import {
  insertEmbed,
  insertUploads,
  removeEmbed,
  replaceEmbed,
  type Embeddable,
} from '@/components/common/editor/attachmentEmbed';
import { DESCRIPTION_SECTION, OTHER_SECTION, fieldSectionId } from '../../utils/bodySections';
import { hasFieldValue } from '@/utils/fieldValues';
import EstimatePill from '@/components/common/fields/EstimatePill';
import IssueCustomFieldPill from '../fields/IssueCustomFieldPill';
import IssueAttachButton from '../shared/IssueAttachButton';
import NewIssueAttachmentStrip from './NewIssueAttachmentStrip';
import NewIssueDropOverlay from './NewIssueDropOverlay';
import NewIssueTemplatePill from './NewIssueTemplatePill';
import Modal, { useModalFullscreen } from '@/components/common/overlay/Modal';
import NewIssueBody from './NewIssueBody';
import AssigneeSelect from '@/components/common/fields/AssigneeSelect';
import DatePill from '@/components/common/fields/DatePill';
import DelegateSelect from '@/components/common/fields/DelegateSelect';
import LabelsSelect from '@/components/common/fields/LabelsSelect';
import PrioritySelect from '@/components/common/fields/PrioritySelect';
import StatusSelect from '@/components/common/fields/StatusSelect';
import TypeSelect from '@/components/common/fields/TypeSelect';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Pill } from '@/components/common/fields/Pill';
import InitiativeSelect from '@/components/common/fields/InitiativeSelect';
import type { PickedInitiative } from '@/components/common/fields/IssueInitiativePicker';
import { useInitiativeQuery } from '@/services/initiatives.service';
import CycleSelect from '@/components/common/fields/CycleSelect';
import ProjectTitlePick from '@/components/common/fields/ProjectTitlePick';
import NewIssuePhoneBar from './NewIssuePhoneBar';
import { useTranslations } from 'next-intl';

// What the person has written so far, for the form of another project.
export interface NewIssueDraft {
  title: string;
  description: string;
  files: File[];
  // The local address each file had in that form, in the same order. The description embeds the
  // files at these addresses, which end with that form.
  fileUrls?: string[];
}

export default function NewIssueModal({
  project,
  defaults,
  initialFiles,
  initialFileUrls,
  refusal,
  beforeCreate,
  createOnEnter = true,
  heading,
  relation,
  projectChoices,
  onProjectChange,
  onClose,
  onCreated,
}: {
  project: ProjectDetail;
  defaults: NewIssueDefaults;
  initialFiles?: File[];
  // Where the description embeds each of `initialFiles`, when it comes from another form.
  initialFileUrls?: string[];
  // Why this issue cannot be created in this project. Shown in the form and blocks it.
  refusal?: string | null;
  beforeCreate?: () => Promise<void>;
  // Off where the text can come from someone else: a held Enter would create the issue unread.
  createOnEnter?: boolean;
  // The header's words for an issue created from another one ("New subtask of ISS-12").
  heading?: string;
  // How it relates to the issue it is created from ("Blocked by ISS-12").
  relation?: string;
  // The projects the issue can be created in, when it is not tied to one. Picking another one
  // opens the dialog again for that project, once the returned promise is done.
  projectChoices?: Project[];
  onProjectChange?: (projectId: number, written: NewIssueDraft) => void | Promise<void>;
  onClose: () => void;
  onCreated: (created: Issue) => void;
}) {
  const t = useTranslations('issue.create');
  const tFields = useTranslations('issue.fields');
  const { data: session } = useSession();
  const [initial] = useState(() => newIssueInput(project, defaults, session?.user.id ?? null));
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description ?? '');
  const [columnId, setColumnId] = useState(initial.columnId);
  const [typeId, setTypeId] = useState<number | null>(initial.typeId ?? null);
  // Undefined while the initiative is still the one the issue was opened with, named once its
  // title loads.
  const [pickedInitiative, setPickedInitiative] = useState<PickedInitiative | null>();
  const presetId = pickedInitiative === undefined ? (initial.initiativeId ?? null) : null;
  const preset = useInitiativeQuery(presetId).data;
  let initiative = pickedInitiative ?? null;
  if (presetId != null) initiative = { id: presetId, title: preset?.title ?? '…' };
  const [cycle, setCycle] = useState<CycleRef | null>(
    () => project.plannedCycles.find((c) => c.id === initial.cycleId) ?? null,
  );
  const [assigneeUserId, setAssigneeUserId] = useState<string | null>(
    initial.assigneeUserId ?? null,
  );
  const [delegateUserId, setDelegateUserId] = useState<string | null>(
    initial.delegateUserId ?? null,
  );
  const [priority, setPriority] = useState(initial.priority ?? '');
  const [estimatePoints, setEstimatePoints] = useState<number | null>(null);
  const [estimateMinutes, setEstimateMinutes] = useState<number | null>(null);
  const [pointsInvalid, setPointsInvalid] = useState(false);
  const [minutesInvalid, setMinutesInvalid] = useState(false);
  const [startDate, setStartDate] = useState(initial.startDate ?? '');
  const [dueDate, setDueDate] = useState(initial.dueDate ?? '');
  const [labelIds, setLabelIds] = useState<number[]>(initial.labelIds ?? []);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  const [saving, setSaving] = useState(false);
  const [movingTo, setMovingTo] = useState<Project | null>(null);
  const busy = saving || movingTo !== null;
  const { fullscreen, onToggleFullscreen } = useModalFullscreen();
  const isMobile = useIsMobile();

  // Custom fields for the selected type (project-wide + type-scoped), off the
  // scaffold every member already loads. Fields flagged "show in main info" get their
  // own body section; the rest are added on demand from the "…" menu.
  const fieldDefs = useMemo(
    () => fieldDefsForType(project.customFields, typeId),
    [project.customFields, typeId],
  );
  // A member field the dialog was opened with (the board grouped by it) starts
  // filled in, and shows as a property row so it is visible before saving.
  const [activeFieldIds, setActiveFieldIds] = useState<number[]>(() =>
    (defaults.fieldValues ?? []).map((f) => f.fieldId),
  );
  const [fieldValues, setFieldValues] = useState<Record<number, IssueFieldValueInput>>(() =>
    Object.fromEntries((defaults.fieldValues ?? []).map((f) => [f.fieldId, { value: f.userId }])),
  );
  // The custom fields that hold text they cannot save, such as a broken link.
  const [invalidFieldIds, setInvalidFieldIds] = useState<number[]>([]);
  const [justAddedId, setJustAddedId] = useState<number | null>(null);
  // The template applied last, named on its pill.
  const [template, setTemplate] = useState<IssueTemplate | null>(null);
  // Bumped to remount the body, whose editors read their markdown once, when they are created:
  // on every template apply, the same template twice too, and when moved files get their
  // addresses in this form.
  const [bodyKey, setBodyKey] = useState(0);

  const createIssue = useCreateIssue();
  const updateIssue = useUpdateIssue(project.project.ref);
  const setFieldValueMutation = useSetFieldValue(project.project.ref);
  const attachments = useNewIssueAttachments(initialFiles);

  // The files of a draft from another form get new local addresses here, and its embeds
  // follow them. Until then the form cannot be sent.
  const [movedFrom, setMovedFrom] = useState(initialFileUrls?.length ? initialFileUrls : null);
  const { preparing, pending } = attachments;
  useEffect(() => {
    if (!movedFrom || preparing) return;
    setMovedFrom(null);
    setDescription((text) =>
      movedFrom.reduce(
        (moved, url, i) => (pending[i] ? moved.replaceAll(url, pending[i].url) : moved),
        text,
      ),
    );
    setBodyKey((n) => n + 1);
  }, [movedFrom, preparing, pending]);

  // The description editor instance, so a file dropped or pasted anywhere on the
  // modal (not just onto the editor box) can be inserted at the cursor.
  const [descEditor, setDescEditor] = useState<Editor | null>(null);

  // The markdown editors of the body custom fields, so an attachment removed
  // from the strip takes its embeds with it wherever they were inserted.
  const fieldEditors = useRef(new Map<number, Editor>());

  // Which of the body sections is open, so an attachment lands in the editor the
  // user is looking at.
  const [bodySection, setBodySection] = useState(DESCRIPTION_SECTION);

  function activeBodyEditor(): Editor | null {
    if (bodySection === DESCRIPTION_SECTION) return descEditor;
    const fieldId = fieldSectionId(bodySection);
    return fieldId === null ? null : (fieldEditors.current.get(fieldId) ?? null);
  }

  function insertIntoBody(a: Embeddable) {
    const editor = activeBodyEditor();
    if (editor) insertEmbed(editor, editor.state.selection.to, a);
  }

  function removeAttachment(id: number) {
    const item = attachments.remove(id);
    if (!item) return;
    const matches = (url: string) => url === item.url;
    if (descEditor) removeEmbed(descEditor, matches);
    for (const editor of fieldEditors.current.values()) removeEmbed(editor, matches);
  }

  // The annotated image replaces the file it was drawn on, so wherever that file
  // was already inserted now shows the annotated one.
  function annotateAttachment(id: number, file: File) {
    const urls = attachments.replace(id, file);
    if (!urls) return;
    if (descEditor) replaceEmbed(descEditor, urls.from, urls.to);
    for (const editor of fieldEditors.current.values()) replaceEmbed(editor, urls.from, urls.to);
  }

  function insertFilesIntoBody(files: FileList) {
    if (submitting.current || movingTo) return;
    const editor = activeBodyEditor();
    // No editor on screen: still attach the files, they can be inserted later.
    if (!editor) {
      attachments.attach(files);
      return;
    }
    void insertUploads(editor, files, editor.state.selection.to, attachments.uploadFile);
  }

  const { draggedFiles, dragHandlers } = useFileDragZone(insertFilesIntoBody);

  const canAttach = viewerCan(project, 'attachments', 'create');
  useFilePaste(canAttach ? insertFilesIntoBody : null);

  const [addFieldOpen, setAddFieldOpen] = useState(false);

  // Drop shown fields that no longer apply to the selected type. Nothing is shown
  // by default — the user adds fields from the "…" menu.
  useEffect(() => {
    const valid = new Set(fieldDefs.filter((d) => !d.showInBody).map((d) => d.id));
    setActiveFieldIds((prev) => prev.filter((id) => valid.has(id)));
  }, [fieldDefs]);

  // The calendars grey out days that would put one date on the wrong side of the
  // other: the start no later than the due date, the due date no earlier than the
  // start. Equal dates are allowed.
  const latestStart = parseDate(dueDate);
  const earliestDue = parseDate(startDate);

  // Files the person may not add here come from a share or from the project picked before.
  const filesRefused = attachments.pending.length > 0 && !canAttach ? t('cannotAttach') : null;
  const refused = refusal ?? filesRefused;
  const errorMessage = refused ?? error ?? attachments.error;
  const bodyDefs = fieldDefs.filter((d) => d.showInBody);
  const propertyDefs = fieldDefs.filter((d) => !d.showInBody);
  const activeDefs = propertyDefs.filter((d) => activeFieldIds.includes(d.id));
  const availableDefs = propertyDefs.filter((d) => !activeFieldIds.includes(d.id));
  const isInvalid = (def: CustomField) => invalidFieldIds.includes(def.id);
  const canSubmit =
    !busy &&
    !refused &&
    !attachments.blocked &&
    !movedFrom &&
    title.trim() !== '' &&
    !pointsInvalid &&
    !minutesInvalid &&
    !activeDefs.some(isInvalid);

  function toggleLabel(id: number) {
    setLabelIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  function setFieldValue(id: number, patch: IssueFieldValueInput) {
    setFieldValues((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }

  function setFieldInvalid(id: number, invalid: boolean) {
    setInvalidFieldIds((ids) => {
      if (ids.includes(id) === invalid) return ids;
      return invalid ? [...ids, id] : ids.filter((x) => x !== id);
    });
  }

  // Fills the dialog in from a template. A property the template leaves unset
  // presets nothing, so what the dialog already holds stays.
  function applyTemplate(next: IssueTemplate) {
    setTemplate(next);
    setBodyKey((n) => n + 1);
    if (next.titleTemplate) setTitle(next.titleTemplate);
    if (next.descriptionTemplate) setDescription(next.descriptionTemplate);
    if (next.columnId != null) setColumnId(next.columnId);
    if (next.typeId != null) setTypeId(next.typeId);
    if (next.priority != null) setPriority(next.priority);
    if (
      next.assigneeUserId != null &&
      assignableMembers(project.assignees).some((a) => a.userId === next.assigneeUserId)
    ) {
      setAssigneeUserId(next.assigneeUserId);
    }
    if (next.labelIds.length > 0) setLabelIds(next.labelIds);
  }

  async function changeProject(picked: Project) {
    if (busy) return;
    setMovingTo(picked);
    setError(null);
    try {
      const moving = attachments.pending;
      await onProjectChange?.(picked.id, {
        title,
        // Keeps the embeds of the files that go along, and drops those of removed ones.
        description: attachments.resolveEmbeds(
          description,
          new Map(moving.map((item) => [item.url, item.url])),
        ),
        files: moving.map((item) => item.file),
        fileUrls: moving.map((item) => item.url),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setMovingTo(null);
    }
  }

  async function submit() {
    if (!canSubmit || submitting.current) return;
    // The body shows one section at a time, so the field to correct may be off screen.
    if (bodyDefs.some(isInvalid)) {
      setBodySection(OTHER_SECTION);
      return;
    }
    const focused = document.activeElement;
    submitting.current = true;
    setSaving(true);
    setError(null);
    try {
      if (beforeCreate) await beforeCreate();
      const initialDescription = attachments.resolveEmbeds(description).trim();
      let created = await createIssue.mutateAsync({
        projectKey: project.project.ref,
        input: {
          title: title.trim(),
          description: initialDescription || undefined,
          columnId,
          parentId: defaults.parentId ?? null,
          typeId,
          initiativeId: initiative?.id ?? null,
          cycleId: cycle?.id ?? null,
          assigneeUserId,
          delegateUserId,
          priority: priority || null,
          estimatePoints,
          estimateMinutes,
          startDate: startDate || null,
          dueDate: dueDate || null,
          labelIds,
        },
      });
      // The issue exists from here on. A write below that fails is toasted and skipped:
      // stopping would leave the dialog open, and sending it again makes a second issue.
      //
      // Upload the pending files, then point every embed at its stored URL
      // instead of the local blob: one.
      const storedUrls = await attachments.uploadAll(created.id);
      const rewrite = (markdown: string) => attachments.resolveEmbeds(markdown, storedUrls);

      const body = rewrite(description).trim();
      // Without the right to edit the issue its files stay in the attachments panel alone.
      if (body !== initialDescription && viewerCan(project, 'work_items', 'edit')) {
        // The new issue is already visible. If someone edited it during upload,
        // keep their description and leave the files in the attachments panel.
        created = await updateIssue
          .mutateAsync({
            id: created.id,
            patch: { description: body },
            onlyIfDescription: created.description,
          })
          .catch(() => created);
      }

      // Set custom field values on the freshly created issue. Body fields are
      // always applicable; property fields only if the user added them.
      for (const def of fieldDefs) {
        if (!def.showInBody && !activeFieldIds.includes(def.id)) continue;
        const v = fieldValues[def.id];
        if (!hasFieldValue(v)) continue;
        const value = typeof v.value === 'string' ? { ...v, value: rewrite(v.value) } : v;
        await setFieldValueMutation
          .mutateAsync({ issueId: created.id, fieldId: def.id, value })
          .catch(() => null);
      }
      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      submitting.current = false;
      // The form is inert while it saves and loses the focus, which Enter needs to try again.
      flushSync(() => setSaving(false));
      if (focused instanceof HTMLElement) focused.focus();
    }
  }

  // Enter creates the issue when the caret is in the title, or when no element has
  // focus: Radix then keeps focus on the dialog element itself. The handler ignores
  // focus inside the body editors or a nested dialog.
  const titleRef = useRef<HTMLInputElement>(null);
  // No dependency array: the handler reads the state of the current render, so React
  // registers it again after every render.
  useEffect(() => {
    if (!createOnEnter) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Enter' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.isComposing)
        return;
      const active = document.activeElement;
      const isTitleFocused = active === titleRef.current;
      const isDialogFocused =
        active instanceof HTMLElement &&
        active.getAttribute('role') === 'dialog' &&
        active.contains(titleRef.current);
      if (!isTitleFocused && !isDialogFocused) return;
      e.preventDefault();
      if (!canSubmit) return;
      void submit();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  const place = (
    <ProjectTitlePick
      value={movingTo ?? project.project}
      projects={projectChoices ?? []}
      label={t('pickProject')}
      onChange={(picked) => void changeProject(picked)}
    />
  );
  const templatePill = project.issueTemplates.length > 0 && (
    <NewIssueTemplatePill
      templates={project.issueTemplates}
      applied={template}
      onApply={applyTemplate}
    />
  );
  const attachButton = canAttach && (
    <div className="-ms-2">
      <IssueAttachButton onPick={attachments.attach} />
    </div>
  );
  const attachmentStrip = attachments.pending.length > 0 && (
    <NewIssueAttachmentStrip
      items={attachments.pending}
      onInsert={bodySection === OTHER_SECTION ? undefined : insertIntoBody}
      onAnnotate={annotateAttachment}
      onRemove={removeAttachment}
    />
  );

  return (
    // React sends the dialog's events here through its portal, so files may be dropped anywhere
    // on it, the header and the footer included.
    <div className="contents" {...(canAttach ? dragHandlers : {})}>
      <Modal
        title={heading ?? t('title')}
        description={relation}
        bar={
          isMobile ? (
            <NewIssuePhoneBar
              heading={heading}
              place={place}
              canSubmit={canSubmit}
              onSubmit={() => void submit()}
              onClose={onClose}
            />
          ) : undefined
        }
        headerAction={
          templatePill && (
            <div inert={busy} className="max-w-40 shrink-0">
              {templatePill}
            </div>
          )
        }
        scope={place}
        onClose={onClose}
        // The controls of the header come before the title in the DOM, so the title has to
        // claim the focus itself.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus();
        }}
        wide
        fullscreen={fullscreen}
        onToggleFullscreen={onToggleFullscreen}
        footer={
          !isMobile && (
            <>
              <div className="contents" inert={busy}>
                {attachButton}
                {attachmentStrip && (
                  <>
                    <span className="h-6 w-px shrink-0 bg-border" />
                    {attachmentStrip}
                  </>
                )}
              </div>
              <Button className="ms-auto" disabled={!canSubmit} onClick={submit}>
                {t('submit')}
              </Button>
            </>
          )
        }
      >
        <div inert={busy} className={cn('flex min-h-0 flex-col', fullscreen && 'flex-1')}>
          {draggedFiles !== null && <NewIssueDropOverlay count={draggedFiles} />}
          <input
            ref={titleRef}
            // `auto` once there is something to read, so a title keeps the script it
            // was typed in. While the field is empty there is nothing to read from,
            // and it would fall back to left-to-right and strand the placeholder.
            dir={title ? 'auto' : undefined}
            className="w-full bg-transparent text-lg font-semibold outline-none placeholder:text-muted-foreground"
            placeholder={t('titlePlaceholder')}
            maxLength={ISSUE_TITLE_MAX}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <div className={cn('flex min-h-0 flex-col overflow-hidden', fullscreen && 'flex-1')}>
            <NewIssueBody
              key={bodyKey}
              section={bodySection}
              onSectionChange={setBodySection}
              fullscreen={fullscreen}
              description={description}
              onDescriptionChange={setDescription}
              onDescriptionReady={setDescEditor}
              bodyDefs={bodyDefs}
              fieldValues={fieldValues}
              projectKey={project.project.ref}
              assignees={project.assignees}
              onFieldValue={setFieldValue}
              onFieldInvalid={setFieldInvalid}
              onFieldEditorReady={(id, editor) => {
                if (editor) fieldEditors.current.set(id, editor);
                else fieldEditors.current.delete(id);
              }}
              uploadFile={canAttach ? attachments.uploadFile : undefined}
            />
          </div>

          {isMobile && attachmentStrip && <div className="mt-4 flex">{attachmentStrip}</div>}

          <div
            className={cn(
              'flex items-center gap-2',
              bodyDefs.length > 0 ? 'mt-8' : 'mt-4',
              // One row on a phone, so the properties leave the height to the text.
              isMobile
                ? '-mx-4 scrollbar-none! overflow-x-auto px-4 **:data-pill:shrink-0 [&>*]:shrink-0'
                : 'flex-wrap',
            )}
          >
            {isMobile && (
              <>
                {attachButton}
                {templatePill}
              </>
            )}
            <StatusSelect columns={project.columns} value={columnId} onChange={setColumnId} />

            {(assignableMembers(project.assignees).length > 0 || assigneeUserId != null) && (
              <AssigneeSelect
                assignees={project.assignees}
                value={assigneeUserId}
                onChange={setAssigneeUserId}
                placeholder={tFields('assignee')}
              />
            )}

            {project.assignees.some((a) => a.kind === 'agent') && (
              <DelegateSelect
                assignees={project.assignees}
                value={delegateUserId}
                onChange={setDelegateUserId}
                placeholder={tFields('delegate')}
              />
            )}

            <PrioritySelect value={priority} onChange={setPriority} />

            {project.issueTypes.length > 0 && (
              <TypeSelect issueTypes={project.issueTypes} value={typeId} onChange={setTypeId} />
            )}

            {project.project.initiativesEnabled && (
              <InitiativeSelect
                project={project}
                value={initiative}
                onChange={setPickedInitiative}
              />
            )}

            {project.project.cyclesEnabled && (
              <CycleSelect projectKey={project.project.ref} value={cycle} onChange={setCycle} />
            )}

            {project.labels.length > 0 && (
              <LabelsSelect
                labels={project.labels}
                groups={project.labelGroups}
                value={labelIds}
                onToggle={toggleLabel}
              />
            )}

            {project.project.pointsEstimateEnabled && (
              <EstimatePill
                kind="points"
                value={estimatePoints}
                onChange={setEstimatePoints}
                onInvalidChange={setPointsInvalid}
              />
            )}

            {project.project.timeEstimateEnabled && (
              <EstimatePill
                kind="time"
                value={estimateMinutes}
                onChange={setEstimateMinutes}
                onInvalidChange={setMinutesInvalid}
              />
            )}

            <DatePill
              value={startDate || null}
              placeholder={tFields('startDate')}
              onChange={(v) => setStartDate(v ?? '')}
              disabled={latestStart ? { after: latestStart } : undefined}
            />

            <DatePill
              value={dueDate || null}
              placeholder={tFields('dueDate')}
              onChange={(v) => setDueDate(v ?? '')}
              disabled={earliestDue ? { before: earliestDue } : undefined}
            />

            {activeDefs.map((def) => (
              <IssueCustomFieldPill
                key={def.id}
                def={def}
                value={fieldValues[def.id]}
                assignees={project.assignees}
                defaultOpen={def.id === justAddedId}
                onChange={(v) => setFieldValue(def.id, v)}
                onInvalidChange={(invalid) => setFieldInvalid(def.id, invalid)}
              />
            ))}

            {availableDefs.length > 0 && (
              <Popover open={addFieldOpen} onOpenChange={setAddFieldOpen}>
                <PopoverTrigger asChild>
                  <Pill>
                    <MoreHorizontal />
                  </Pill>
                </PopoverTrigger>
                <PopoverContent className="w-56 p-0" align="start">
                  <Command>
                    <CommandInput placeholder={t('addFieldPlaceholder')} />
                    <CommandList>
                      <CommandEmpty>{t('noFields')}</CommandEmpty>
                      <CommandGroup>
                        {availableDefs.map((def) => (
                          <CommandItem
                            key={def.id}
                            value={def.name}
                            onSelect={() => {
                              setActiveFieldIds((ids) => [...ids, def.id]);
                              setJustAddedId(def.id);
                              setAddFieldOpen(false);
                            }}
                          >
                            <span className="flex-1">{def.name}</span>
                            <span className="text-xs text-muted-foreground">{def.fieldType}</span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            )}
          </div>

          {errorMessage && <p className="mt-3 text-xs text-destructive">{errorMessage}</p>}
        </div>
      </Modal>
    </div>
  );
}
