'use client';

import { useTranslations } from 'next-intl';
import { useBrand } from '@/cloud';
import CodeBlock from '@/components/common/CodeBlock';
import type { McpOAuthClient } from '../utils/clients';

export default function McpClientSteps({ client }: { client: McpOAuthClient }) {
  const t = useTranslations('mcp');
  const app = useBrand().name;

  return (
    <div className="space-y-3">
      <ol className="list-decimal space-y-3 ps-5 text-sm marker:text-muted-foreground">
        {client.steps.map((step) => (
          <li key={step.key} className="space-y-2 ps-1">
            <p>
              {t.rich(step.key, {
                app,
                file: step.file ?? '',
                code: (chunks) => <code className="font-mono text-xs">{chunks}</code>,
              })}
            </p>
            {step.code && <CodeBlock code={step.code} />}
          </li>
        ))}
      </ol>
      {client.noteKey && <p className="text-xs text-muted-foreground">{t(client.noteKey)}</p>}
    </div>
  );
}
