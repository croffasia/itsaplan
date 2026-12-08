'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { HttpTool } from './useHttpTools';

// What a team member without the edit right sees of a tool: its values as text.
export default function HttpToolView({ tool, onClose }: { tool: HttpTool; onClose: () => void }) {
  const t = useTranslations('zuna.httpTools');
  const tCommon = useTranslations('common');
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
        <dt className="text-muted-foreground">{t('credential')}</dt>
        <dd dir="auto">{tool.credentialLabel ?? '—'}</dd>
        <dt className="text-muted-foreground">{t('label')}</dt>
        <dd dir="auto">{tool.label}</dd>
        <dt className="text-muted-foreground">{t('name')}</dt>
        <dd dir="ltr" className="font-mono text-xs">
          {tool.name}
        </dd>
        <dt className="text-muted-foreground">{t('description')}</dt>
        <dd dir="auto">{tool.description}</dd>
        <dt className="text-muted-foreground">{t('request')}</dt>
        <dd dir="ltr" className="font-mono text-xs">
          {tool.method} {tool.path}
        </dd>
      </dl>
      <div className="space-y-2">
        <p className="text-sm font-medium">{t('params')}</p>
        {tool.params.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t('noParams')}</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {tool.params.map((param) => (
              <li key={param.name}>
                <span dir="ltr" className="font-mono text-xs">
                  {param.name}
                </span>
                <span className="text-muted-foreground">
                  {' · '}
                  {t(`in.${param.in}`)} · {t(`type.${param.type}`)}
                  {param.required && ` · ${t('required')}`}
                </span>
                {param.description && (
                  <p dir="auto" className="text-xs text-muted-foreground">
                    {param.description}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t('readOnly')}</p>
      <div className="flex justify-end border-t border-border/50 pt-4">
        <Button type="button" variant="ghost" onClick={onClose}>
          {tCommon('close')}
        </Button>
      </div>
    </div>
  );
}
