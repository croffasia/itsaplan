'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import type { Role } from '@/lib/api/endpoints/roles';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const NONE = 'none';

export default function RoleStartFrom({
  roles,
  value,
  onChange,
}: {
  roles: Role[];
  value: Role | null;
  onChange: (role: Role | null) => void;
}) {
  const t = useTranslations('permissions');
  const id = useId();

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t('editor.startFrom')}</Label>
      <Select
        value={value ? String(value.id) : NONE}
        onValueChange={(next) => onChange(roles.find((r) => String(r.id) === next) ?? null)}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t('levels.none')}</SelectItem>
          {roles.map((role) => (
            <SelectItem key={role.id} value={String(role.id)}>
              {role.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
