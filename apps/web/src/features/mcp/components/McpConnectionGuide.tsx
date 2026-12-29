'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import CodeBlock from '@/components/common/CodeBlock';
import SettingsSection from '@/components/common/page/SettingsSection';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MCP_METHODS, MCP_URL } from '../utils/clients';
import McpClientTabs from './McpClientTabs';

export default function McpConnectionGuide() {
  const t = useTranslations('mcp');
  // Kept above the methods, so switching one keeps the chosen app.
  const [clientId, setClientId] = useState<string | null>(null);

  return (
    <Tabs defaultValue={MCP_METHODS[0]}>
      <SettingsSection
        title={t('oauth.configuration')}
        action={
          MCP_METHODS.length > 1 && (
            <TabsList aria-label={t('oauth.methodTabsAria')}>
              <TabsTrigger value="oauth">{t('oauth.method')}</TabsTrigger>
              <TabsTrigger value="apiKey">{t('oauth.personalKey')}</TabsTrigger>
            </TabsList>
          )
        }
      >
        {MCP_METHODS.map((method) => (
          <TabsContent key={method} value={method}>
            <McpClientTabs method={method} clientId={clientId} onClientChange={setClientId} />
          </TabsContent>
        ))}
        <div className="space-y-2">
          <span className="text-xs font-medium text-muted-foreground">{t('endpoint')}</span>
          <CodeBlock code={MCP_URL} />
        </div>
      </SettingsSection>
    </Tabs>
  );
}
