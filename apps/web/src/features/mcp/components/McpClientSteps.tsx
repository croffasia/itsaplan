'use client';

import { useTranslations } from 'next-intl';
import { useBrand } from '@/cloud';
import CodeBlock from '@/components/common/CodeBlock';
import { cn } from '@/lib/utils';
import { API_KEY_PLACEHOLDER, type McpStep } from '../utils/clients';
import McpCopyUrlLink from './McpCopyUrlLink';

export default function McpClientSteps({ steps }: { steps: McpStep[] }) {
  const t = useTranslations('mcp');
  const app = useBrand().name;
  const numbered = steps.length > 1 && steps.every((step) => step.key);

  return (
    <ol
      className={cn(
        'space-y-3 text-sm',
        numbered && 'list-decimal ps-5 marker:text-muted-foreground',
      )}
    >
      {steps.map((step) => (
        <li key={step.key ?? step.code} className={cn('space-y-2', numbered && 'ps-1')}>
          {step.key && step.copyAndOpen && (
            <McpCopyUrlLink href={step.copyAndOpen} label={t(step.key)} />
          )}
          {step.key && !step.copyAndOpen && (
            <p>
              {t.rich(step.key, {
                app,
                file: step.file ?? '',
                apiKey: API_KEY_PLACEHOLDER,
                code: (chunks) => (
                  <code dir="ltr" className="font-mono text-xs">
                    {chunks}
                  </code>
                ),
              })}
            </p>
          )}
          {step.code && <CodeBlock code={step.code} />}
        </li>
      ))}
    </ol>
  );
}
