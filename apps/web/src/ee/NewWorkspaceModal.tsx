'use client';

import { useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { workspacePath } from '@/utils/paths';
import { useCreateWorkspace } from './useCreateWorkspace';

// Creates a workspace the caller owns and opens its settings.
export default function NewWorkspaceModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations('zuna.newWorkspace');
  const router = useRouter();
  const create = useCreateWorkspace();
  const [name, setName] = useState('');
  // An empty field is reported only after a submit, not while the form is being filled.
  const [submitted, setSubmitted] = useState(false);
  const nameError = submitted && name.trim() === '';

  function submit() {
    setSubmitted(true);
    if (create.isPending || name.trim() === '') return;
    create.mutate(name.trim(), {
      onSuccess: (workspace) => {
        onClose();
        router.push(workspacePath(workspace.id));
      },
    });
  }

  function submitOnEnter(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) submit();
  }

  return (
    <Modal title={t('title')} onClose={onClose} className="pb-3">
      <div className="flex flex-col gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="new-workspace-name">{t('name')}</Label>
          <Input
            id="new-workspace-name"
            dir={name ? 'auto' : undefined}
            value={name}
            maxLength={60}
            aria-invalid={nameError}
            aria-describedby={nameError ? 'new-workspace-name-error' : undefined}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={submitOnEnter}
            autoFocus
          />
          {nameError && (
            <p id="new-workspace-name-error" className="text-xs text-destructive">
              {t('nameRequired')}
            </p>
          )}
        </div>
        <div className="flex items-center border-t pt-3">
          <Button className="ms-auto" disabled={create.isPending} onClick={submit}>
            {t('submit')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
