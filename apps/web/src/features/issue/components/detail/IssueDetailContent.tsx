import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { Direction } from 'radix-ui';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { IssueRelations } from '@/lib/api/endpoints/issues';
import type { MentionSource } from '@/lib/api/endpoints/mentions';
import { usePermissions } from '@/hooks/usePermissions';
import { usePersistedWidth } from '@/hooks/usePersistedWidth';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import ResizeGrip from '@/components/common/ResizeGrip';
import { useIssueDetail } from '../../hooks/useIssueDetail';
import { usePersistedOpen, usePersistedOpenGroups } from '@/hooks/usePersistedOpen';
import { useFilePaste } from '../../hooks/useFilePaste';
import { fieldSaveKey } from '@/utils/fieldValues';
import { ISSUE_TITLE_MAX } from '@/utils/issueTitle';
import { useIssueImages } from '../../hooks/useIssueImages';
import IssueAddBar, { type IssueAddTarget } from './IssueAddBar';
import IssueDetailSections from './IssueDetailSections';
import IssueRepositoryIssueLink from './IssueRepositoryIssueLink';
import IssueActivityFeed from './IssueActivityFeed';
import IssueAttachmentViewer from './IssueAttachmentViewer';
import LastCommentBubble from './LastCommentBubble';
import IssueDetailSkeleton from './IssueDetailSkeleton';
import IssueStatusTimeline from './IssueStatusTimeline';
import MarkdownEditor from '@/components/common/editor/MarkdownEditor';
import IssueCustomFieldBody from '@/components/common/fields/IssueCustomFieldBody';
import IssueProperties from './IssueProperties';
import IssuePanelProperties from './IssuePanelProperties';
import IssueQuickProperties from '@/components/common/issue-properties/IssueQuickProperties';
import IssueActionsBar from '../actions/IssueActionsBar';
import {
  PROPERTIES_MAX_W,
  PROPERTIES_MIN_W,
  PROPERTIES_W,
  propertiesWidthKey,
} from '../../utils/propertiesWidth';
import { useTranslations } from 'next-intl';
import { useRecentIssues } from '@/hooks/useRecentIssues';
import { IssueTitleExtras } from '@/cloud';

// The body of a issue — title, description, markdown custom fields, the
// Properties, the add bar, the sections that have something in them, and the
// activity feed. Shared by the side panel (IssueDetail) and the full-page view
// (IssueViewPage); each supplies its own surrounding chrome (close button /
// breadcrumbs). Without work_items edit every part of it renders as a static value.
// In a single column a quick row under the title holds the state, priority, people and
// due date, and the Properties there leave those out.
// Data loading and mutations live in useIssueDetail; this component is layout only.
export default function IssueDetailContent({
  project,
  issueId,
  onIssueLoaded,
  onDeleted,
  layout = 'panel',
  commentId = null,
}: {
  project: ProjectDetail;
  issueId: number;
  onIssueLoaded?: (issue: IssueRelations) => void;
  // Called after the issue is deleted, so the surrounding chrome can leave the
  // now-gone issue (close the panel / return to the project).
  onDeleted?: () => void;
  // 'panel' stacks everything in one column (side panel). 'page' puts the
  // Properties in a right sidebar fixed to the viewport edge (Linear full-page
  // layout), and stacks them into the column below xl. 'split' is the same
  // two-column shape but in normal flow (no fixed positioning), so it fits
  // inside a narrower container like the inbox pane.
  layout?: 'panel' | 'page' | 'split';
  // The comment to bring into view: the one a link or a notification points at.
  commentId?: number | null;
}) {
  const t = useTranslations('issue');
  const tCommon = useTranslations('common');
  const tEditor = useTranslations('issue.editor');
  const direction = Direction.useDirection();
  const {
    issue,
    fieldDefs,
    patch,
    setField,
    toggleLabel,
    insertAttachment,
    attachFiles,
    uploadFile,
    imageAttachments,
    editorKey,
    descriptionSaved,
    setDescEditor,
    activityView,
  } = useIssueDetail(project, issueId, onIssueLoaded);
  const permissions = usePermissions(project);
  const canReadAgentRuns =
    permissions.can('ai_agents', 'read') && permissions.can('work_items', 'read');
  const effectiveActivityView =
    activityView.tab === 'agentRuns' && !canReadAgentRuns
      ? { ...activityView, tab: 'all' as const }
      : activityView;
  const canEdit = permissions.can('work_items', 'edit');
  const canAttach = permissions.can('attachments', 'create');
  const canEditFiles = permissions.can('attachments', 'edit');
  const editorUpload = canAttach ? uploadFile : undefined;
  const images = useIssueImages(issueId, canEditFiles);
  const features = useProjectFeatures();
  useFilePaste(canEdit && canAttach && issue ? (files) => void attachFiles(files) : null);
  const { visit } = useRecentIssues(project.project.ref);
  const loadedId = issue?.id;
  useEffect(() => {
    if (loadedId !== undefined) visit(loadedId);
  }, [loadedId, visit]);
  const properties = usePersistedOpen('issue-properties-open');
  const propertyGroups = usePersistedOpenGroups('issue-property-groups-closed');
  const { width: propertiesWidth, setWidth: setPropertiesWidth } = usePersistedWidth(
    propertiesWidthKey(project.project.key),
    PROPERTIES_W,
    PROPERTIES_MIN_W,
    PROPERTIES_MAX_W,
  );
  const textMentions: MentionSource = {
    projectKey: project.project.ref,
    on: 'issue',
    place: 'text',
  };
  const feedRef = useRef<HTMLDivElement>(null);
  // What the person is adding, from the add bar or from a section's heading. Held here
  // because both open the same dialog or inline form, and an empty section shows only
  // while it is being added to.
  const [adding, setAdding] = useState<IssueAddTarget | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  if (!issue) return <IssueDetailSkeleton />;

  const heading = (
    <>
      <div className="flex items-start gap-2">
        {issue.archivedAt && (
          <span className="mt-1 shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground uppercase">
            {t('archived')}
          </span>
        )}
        {canEdit ? (
          // A textarea, not an input, so a long title wraps and is shown in full.
          // Its value stays single-line: Enter commits instead of inserting a
          // newline, and pasted line breaks are collapsed on blur.
          <textarea
            // Laid out by the script the title is written in, not the interface
            // language, so an Arabic title reads correctly in an English session.
            dir="auto"
            className="field-sizing-content min-w-0 flex-1 resize-none bg-transparent text-lg leading-snug font-semibold outline-none placeholder:text-muted-foreground"
            rows={1}
            placeholder={t('titlePlaceholder')}
            maxLength={ISSUE_TITLE_MAX}
            defaultValue={issue.title}
            key={`title-${issue.title}`}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.blur();
              }
              // The Escape that leaves the field also blurs it, which saves what it holds.
              if (e.key === 'Escape') e.currentTarget.value = issue.title;
            }}
            onBlur={(e) => {
              const next = e.target.value.replace(/\s+/g, ' ').trim();
              e.target.value = next;
              if (next && next !== issue.title) patch({ title: next });
            }}
          />
        ) : (
          <h1 dir="auto" className="min-w-0 flex-1 text-lg leading-snug font-semibold">
            {issue.title}
          </h1>
        )}
      </div>
      {issue.repositoryIssue && (
        <IssueRepositoryIssueLink issue={issue.repositoryIssue} className="mt-1" />
      )}
      <IssueTitleExtras project={project} issue={issue} />
    </>
  );

  // Apart from the heading, so a single column can show the quick row between the two.
  const body = (
    <>
      {(canEdit || issue.description.trim() !== '') && (
        <MarkdownEditor
          className="issue-description mt-4"
          placeholder={tEditor('descriptionPlaceholder')}
          defaultValue={issue.description}
          key={editorKey}
          editable={canEdit}
          onReady={setDescEditor}
          uploadFile={editorUpload}
          imageAttachments={imageAttachments}
          mentions={textMentions}
          imageActions={images.actions}
          onBlur={(md) => {
            if (md === issue.description) return;
            descriptionSaved(md);
            patch({ description: md });
          }}
        />
      )}
      {images.opened && (
        <IssueAttachmentViewer
          issueId={issueId}
          attachment={images.opened.attachment}
          editable={canEditFiles}
          editing={images.opened.editing}
          onClose={images.close}
        />
      )}

      {fieldDefs
        .filter((def) => def.showInBody)
        .map((def) => {
          const current = issue.fields.find((f) => f.fieldId === def.id);
          return (
            <IssueCustomFieldBody
              key={def.id}
              def={def}
              current={current}
              assignees={project.assignees}
              saveKey={fieldSaveKey(def.id, current)}
              uploadFile={editorUpload}
              imageAttachments={imageAttachments}
              onSetField={setField}
              readOnly={!canEdit}
              mentions={textMentions}
            />
          );
        })}
    </>
  );

  const sections = (
    <IssueDetailSections
      project={project}
      issue={issue}
      adding={adding}
      onAddingChange={setAdding}
      fileInput={fileInput}
      onInsertAttachment={insertAttachment}
    />
  );
  const renderAddBar = (className: string) => (
    <IssueAddBar
      project={project}
      issue={issue}
      onAdd={setAdding}
      onAddFiles={() => fileInput.current?.click()}
      className={className}
    />
  );

  const quickProperties = (
    <IssueQuickProperties
      project={project}
      issue={issue}
      fieldDefs={fieldDefs}
      onPatch={patch}
      onSetField={setField}
      onToggleLabel={toggleLabel}
      readOnly={!canEdit}
    />
  );

  // Mounted per issue, so the empty rows it keeps on screen belong to one issue.
  const renderProperties = (className?: string, withoutSummary?: boolean) => (
    <IssueProperties
      key={issue.id}
      project={project}
      issue={issue}
      fieldDefs={fieldDefs}
      onPatch={patch}
      onSetField={setField}
      onToggleLabel={toggleLabel}
      uploadFile={editorUpload}
      imageAttachments={imageAttachments}
      watchers={issue.watchers}
      readOnly={!canEdit}
      className={className}
      withoutSummary={withoutSummary}
      open={properties.open}
      onToggle={properties.toggle}
      groupsOpen={propertyGroups}
    />
  );
  // In a sidebar the section follows the actions row, which needs less room above
  // it than the content block it follows in a single column.
  const sidebarProperties = renderProperties('mt-3 pt-4');
  const columnProperties = renderProperties(undefined, true);

  const actions = <IssueActionsBar project={project} issue={issue} onDeleted={onDeleted} />;

  // The sidebar grows towards the content, so the pointer moving away from the
  // edge the panel sits on is what widens it.
  const propertiesGrip = (
    <ResizeGrip
      label={tCommon('resizePropertiesPanel')}
      className="absolute inset-y-0 start-0 -ms-3"
      onDrag={(deltaX) =>
        setPropertiesWidth(propertiesWidth + (direction === 'rtl' ? deltaX : -deltaX))
      }
    />
  );
  // The dragged width reaches the layout as a variable, since the two blocks it
  // sizes only take it from the breakpoint where the sidebar exists.
  const propertiesWidthVar = { '--issue-properties-w': `${propertiesWidth}px` } as CSSProperties;

  // A feed entry stores the author's name, not their picture, so the uploaded avatar
  // comes from the project's candidate list by actor id. An author who is no longer a
  // member falls back to the initials circle.
  const imageByUserId = new Map(project.assignees.map((a) => [a.userId, a.image]));

  const activity = (
    <>
      {features.issueStats && (
        <IssueStatusTimeline
          issueId={issue.id}
          columns={project.columns}
          imageByUserId={imageByUserId}
        />
      )}
      <div ref={feedRef}>
        <IssueActivityFeed
          issueId={issue.id}
          projectKey={project.project.ref}
          sequenceNumber={issue.sequenceNumber}
          columns={project.columns}
          imageByUserId={imageByUserId}
          view={effectiveActivityView}
          canReadAgentRuns={canReadAgentRuns}
          commentId={commentId}
          repositoryIssue={issue.repositoryIssue ?? null}
        />
      </div>
      {/* The reader came for that comment, and the bubble would rise while the feed
          loads the pages before it. */}
      {commentId == null && (
        <LastCommentBubble
          key={issue.id}
          issueId={issue.id}
          feedRef={feedRef}
          imageByUserId={imageByUserId}
          view={effectiveActivityView}
        />
      )}
    </>
  );

  if (layout === 'page') {
    // From xl the issue content sits at the start edge and the actions with
    // Properties are pinned to the end edge of IssueViewPage's non-scrolling frame (out
    // of flow), so they never shift the content; the end margin reserves their width so
    // the two do not overlap.
    // Below xl there is no room for two columns, so the same two blocks are shown
    // inside the content column instead — the actions above the title, the quick row
    // under it, Properties under the description.
    return (
      <>
        <div className="max-w-3xl xl:me-(--issue-properties-w)" style={propertiesWidthVar}>
          <div className="sticky top-0 z-10 -mt-6 bg-background/85 pt-6 pb-3 backdrop-blur-md xl:hidden">
            {actions}
          </div>
          {heading}
          <div className="xl:hidden">{quickProperties}</div>
          {body}
          {renderAddBar('mt-5')}
          <div className="xl:hidden">{columnProperties}</div>
          {sections}
          {activity}
        </div>
        <aside
          className="hidden xl:absolute xl:end-6 xl:top-4 xl:flex xl:h-[calc(100%-2.5rem)] xl:w-(--issue-properties-w) xl:flex-col"
          style={propertiesWidthVar}
        >
          {propertiesGrip}
          <div className="min-h-0 overflow-y-auto">
            {actions}
            {sidebarProperties}
          </div>
        </aside>
      </>
    );
  }

  if (layout === 'split') {
    // Two columns in normal flow: content on the left, Properties as a right
    // sidebar. Unlike 'page' the sidebar is not viewport-fixed, so it stays inside
    // a narrower host (the inbox detail pane) without overlapping the content.
    // The breakpoint is the pane's own width, not the viewport's: from 64rem the text
    // keeps about 640px beside the Properties, below it they stack. The container
    // wraps the flex row rather than being it — an element cannot query itself.
    return (
      <div className="@container">
        <div className="flex gap-8">
          <div className="min-w-0 flex-1">
            <div className="@5xl:hidden">{actions}</div>
            {heading}
            <div className="@5xl:hidden">{quickProperties}</div>
            {body}
            {renderAddBar('mt-5')}
            <div className="@5xl:hidden">{columnProperties}</div>
            {sections}
            {activity}
          </div>
          <aside
            className="relative hidden w-(--issue-properties-w) shrink-0 @5xl:block"
            style={propertiesWidthVar}
          >
            {propertiesGrip}
            {actions}
            {sidebarProperties}
          </aside>
        </div>
      </div>
    );
  }

  // The panel renders the actions in its header row (see IssueDetail), so the
  // panel body omits them. The Properties section is remounted per issue, so the empty
  // fields it keeps belong to one issue.
  // The wrapper is what the bubble sticks inside: without it the bubble's parent would
  // be the panel's scroll container, which bounds a sticky child to the first screen
  // of the scroll.
  return (
    <div>
      {heading}
      {quickProperties}
      {body}
      {renderAddBar('mt-5')}
      <IssuePanelProperties
        key={issue.id}
        project={project}
        issue={issue}
        fieldDefs={fieldDefs}
        onPatch={patch}
        onSetField={setField}
        onToggleLabel={toggleLabel}
        uploadFile={editorUpload}
        imageAttachments={imageAttachments}
        watchers={issue.watchers}
        readOnly={!canEdit}
      />
      {sections}
      {activity}
    </div>
  );
}
