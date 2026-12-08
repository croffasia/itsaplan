'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import HttpToolParamRow from './HttpToolParamRow';
import type { HttpToolInput, HttpToolParam } from './useHttpTools';

// The next parameter is the first {name} in the path not listed yet, so a path's parameters
// are one click each.
function nextParam({ path, method, params }: HttpToolInput): HttpToolParam {
  const listed = new Set(params.map((p) => p.name));
  const open = [...path.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)]
    .map((m) => m[1])
    .find((name) => !listed.has(name));
  if (open) return { name: open, in: 'path', type: 'string', required: true, description: '' };
  return {
    name: '',
    in: method === 'GET' ? 'query' : 'body',
    type: 'string',
    required: false,
    description: '',
  };
}

export default function HttpToolParamList({
  value,
  onChange,
}: {
  value: HttpToolInput;
  onChange: (params: HttpToolParam[]) => void;
}) {
  const t = useTranslations('zuna.httpTools');
  const { params } = value;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">{t('params')}</p>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-8 gap-1.5"
          onClick={() => onChange([...params, nextParam(value)])}
        >
          <Plus className="size-3.5" />
          {t('addParam')}
        </Button>
      </div>
      {params.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t('noParams')}</p>
      ) : (
        params.map((param, index) => (
          <HttpToolParamRow
            key={index}
            param={param}
            onChange={(next) =>
              onChange(params.map((p, i) => (i === index ? { ...p, ...next } : p)))
            }
            onRemove={() => onChange(params.filter((_, i) => i !== index))}
          />
        ))
      )}
    </div>
  );
}
