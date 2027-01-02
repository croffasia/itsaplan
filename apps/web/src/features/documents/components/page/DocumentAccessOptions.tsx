'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { DocumentVisibility } from '@/lib/api/endpoints/documents';
import { useDocumentSpace } from '../../context/documentSpace';
import { useDocumentAccessCandidates } from '../../services/documents.service';
import { DOCUMENT_ACCESS_ICON } from '../../utils/documentAccess';
import { Button } from '@/components/ui/button';
import DocumentAccessOption from './DocumentAccessOption';
import DocumentAccessPeople from './DocumentAccessPeople';

// Who can open the page, for its owner: everyone who reads its space, chosen people, or the owner
// alone.
export default function DocumentAccessOptions({
  spaceKey,
  documentId,
  memberIds,
  mode,
  pending,
  ownLink,
  subpageLinks,
  disabled,
  pickerOpen,
  onPickerOpenChange,
  onPick,
  onConfirm,
  onCancel,
  onMembersChange,
}: {
  spaceKey: string;
  documentId: number;
  memberIds: string[];
  mode: DocumentVisibility;
  pending: DocumentVisibility | null;
  ownLink: boolean;
  subpageLinks: boolean;
  disabled: boolean;
  pickerOpen: boolean;
  onPickerOpenChange: (open: boolean) => void;
  onPick: (visibility: DocumentVisibility) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onMembersChange: (memberIds: string[]) => void;
}) {
  const t = useTranslations('documents');
  const tCommon = useTranslations('common');
  const space = useDocumentSpace();
  const { data: candidates } = useDocumentAccessCandidates(spaceKey, documentId);
  const option = (visibility: DocumentVisibility, label: string) => (
    <DocumentAccessOption
      icon={DOCUMENT_ACCESS_ICON[visibility]}
      label={label}
      checked={mode === visibility}
      disabled={disabled}
      onSelect={() => onPick(visibility)}
    />
  );
  const restricted = option('restricted', t('access.specificPeople'));

  return (
    <>
      <div role="radiogroup" aria-label={t('access.whoCanOpen')} className="flex flex-col">
        {option('public', t('access.everyoneIn', { project: space?.name ?? '' }))}
        {mode === 'restricted' && pending === null ? (
          <div className="-mx-1.5 rounded-md bg-muted/60 px-1.5 pb-1.5">
            {restricted}
            <DocumentAccessPeople
              candidates={candidates}
              memberIds={memberIds}
              disabled={disabled}
              open={pickerOpen}
              onOpenChange={onPickerOpenChange}
              onChange={onMembersChange}
            />
          </div>
        ) : (
          restricted
        )}
        {option('private', t('access.onlyYou'))}
      </div>
      {pending && (
        <div className="mt-2 flex flex-col gap-2 rounded-md bg-warning/12 px-3 py-2.5 text-[13px]">
          <p className="flex gap-2">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
            <span>
              {ownLink && `${t('access.turnsOffLink')} `}
              {subpageLinks && t('access.turnsOffSubpageLinks')}
            </span>
          </p>
          <div className="flex flex-wrap justify-end gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2.5 text-[13px] text-muted-foreground"
              disabled={disabled}
              onClick={onCancel}
            >
              {tCommon('cancel')}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={disabled}
              className="h-7 px-2.5 text-[13px]"
              onClick={onConfirm}
            >
              {subpageLinks ? t('access.turnOffLinks') : t('access.turnOffLink')}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
