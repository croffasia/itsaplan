import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Bot } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogContent,
  DialogFooter,
} from '@/components/ui/dialog';
import { useSetFieldValue } from '@/services/issues.service';
import { qk } from '@/services/queryKeys';
import type { Responsibility } from '@/lib/api/endpoints/responsibilities';
import type { MatrixRow } from '../utils/matrix';

export default function MatrixAssignment({
  row: { project, issue },
  role,
  workspaceId,
  close,
}: {
  row: MatrixRow;
  role: Responsibility;
  workspaceId: number;
  close: () => void;
}) {
  const t = useTranslations('responsibilities');
  const c = useTranslations('common');
  const save = useSetFieldValue(project.ref);
  const client = useQueryClient();
  const [original] = useState(issue[role]);
  const [picked, setPicked] = useState(original);
  const stale =
    original.length !== issue[role].length || original.some((id) => !issue[role].includes(id));
  const [search, setSearch] = useState('');
  const field = project.fields.find((f) => f.id === project.config[role]);
  if (!field || !project.canEdit || issue.unavailable.includes(role)) return null;
  const multi = field.fieldType === 'multi_member';
  const options = project.members.filter(
    (m) =>
      (field.memberScope === 'all' || m.isAgent === (field.memberScope === 'agents')) &&
      m.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const addsAgent = project.members.some(
    (m) => m.isAgent && picked.includes(m.id) && !original.includes(m.id),
  );
  const submit = () =>
    save.mutate(
      {
        issueId: issue.id,
        fieldId: field.id,
        value: {
          matrix: { role, previous: original },
          ...(multi ? { userIds: picked } : { value: picked[0] ?? null }),
        },
      },
      {
        onError: () =>
          void client.invalidateQueries({ queryKey: qk.responsibilities(workspaceId) }),
        onSuccess: () => {
          void client.invalidateQueries({ queryKey: qk.responsibilities(workspaceId) });
          close();
        },
      },
    );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t(role === 'owner' && project.config.framework === 'RACI' ? 'accountable' : role)} ·{' '}
            <span dir="auto">{field.name}</span>
          </DialogTitle>
          <DialogDescription>
            <bdi>
              {project.ref} · {issue.identifier}
            </bdi>{' '}
            — <bdi>{issue.title}</bdi>
          </DialogDescription>
        </DialogHeader>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={c('search')}
          placeholder={c('search')}
        />
        <fieldset disabled={save.isPending} className="max-h-[42svh] space-y-1 overflow-auto">
          {options.map((member) => (
            <label
              key={member.id}
              className="flex cursor-pointer items-center gap-2 rounded-md p-2 text-sm hover:bg-muted"
            >
              <input
                type={multi ? 'checkbox' : 'radio'}
                name="assignment"
                checked={picked.includes(member.id)}
                onChange={(e) => {
                  if (!multi) setPicked([member.id]);
                  else
                    setPicked(
                      e.target.checked
                        ? [...picked, member.id]
                        : picked.filter((id) => id !== member.id),
                    );
                }}
              />
              {member.isAgent && <Bot className="size-4" />}
              <bdi>{member.name}</bdi>
            </label>
          ))}
        </fieldset>
        {addsAgent && (
          <p role="status" className="text-sm text-amber-700 dark:text-amber-400">
            {t('agentWarning')}
          </p>
        )}
        {stale && (
          <p role="alert" className="text-sm text-destructive">
            {t('changed')}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" disabled={save.isPending} onClick={() => setPicked([])}>
            {c('clear')}
          </Button>
          <Button variant="outline" disabled={save.isPending} onClick={close}>
            {c('cancel')}
          </Button>
          <Button disabled={save.isPending || stale} onClick={submit}>
            {save.isPending ? c('saving') : c('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
