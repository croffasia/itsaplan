'use client';

import { useTranslations } from 'next-intl';
import { useBrand } from '@/cloud';
import SettingsCard from '@/components/common/page/SettingsCard';
import CodeBlock from '@/components/common/CodeBlock';

type McpOAuthGuideProps = {
  mcpUrl: string;
  discoveryUrl: string;
};

export default function McpOAuthGuide({ mcpUrl, discoveryUrl }: McpOAuthGuideProps) {
  const t = useTranslations('mcp');
  const app = useBrand().name;

  return (
    <SettingsCard className="space-y-5 p-5">
      <p className="text-sm text-muted-foreground">{t('oauth.description', { app })}</p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <span className="text-xs font-medium text-muted-foreground">{t('endpoint')}</span>
          <CodeBlock code={mcpUrl} />
        </div>
        <div className="space-y-2">
          <span className="text-xs font-medium text-muted-foreground">{t('oauth.discovery')}</span>
          <CodeBlock code={discoveryUrl} />
        </div>
      </div>

      <ol className="space-y-2 border-s-2 border-primary/30 ps-4 text-sm text-muted-foreground">
        <li>{t('oauth.steps.add')}</li>
        <li>{t('oauth.steps.paste')}</li>
        <li>{t('oauth.steps.choose')}</li>
        <li>{t('oauth.steps.signIn', { app })}</li>
      </ol>

      <p className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
        {t('oauth.security', { app })}
      </p>
    </SettingsCard>
  );
}
