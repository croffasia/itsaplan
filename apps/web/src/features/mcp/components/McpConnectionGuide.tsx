'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import SettingsCard from '@/components/common/page/SettingsCard';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MCP_KEY_CLIENTS, MCP_OAUTH_CLIENTS, MCP_URL } from '../utils/clients';
import McpClientSteps from './McpClientSteps';
import CodeBlock from '@/components/common/CodeBlock';

// The literal the reader swaps for their own key. Passed as a value rather than
// written into the messages: angle brackets in a message are parsed as rich-text tags.
const API_KEY_PLACEHOLDER = '<API_KEY>';

export default function McpConnectionGuide({ method }: { method: 'oauth' | 'apiKey' }) {
  const t = useTranslations('mcp');
  const clients = method === 'oauth' ? MCP_OAUTH_CLIENTS : MCP_KEY_CLIENTS;

  return (
    <SettingsCard className="space-y-5 p-5">
      <p className="text-sm text-muted-foreground">
        {method === 'oauth'
          ? t('oauth.description')
          : t.rich('keyHint', {
              apiKey: API_KEY_PLACEHOLDER,
              link: (chunks) => (
                <Link
                  href="/account/api-keys"
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  {chunks}
                </Link>
              ),
              code: (chunks) => <code className="font-mono text-xs">{chunks}</code>,
            })}
      </p>

      <div className="space-y-2">
        <span className="text-xs font-medium text-muted-foreground">{t('endpoint')}</span>
        <CodeBlock code={MCP_URL} />
      </div>

      <Tabs defaultValue={clients[0].label} className="gap-3">
        <TabsList aria-label={t('clientTabsAria')}>
          {clients.map((c) => (
            <TabsTrigger key={c.label} value={c.label}>
              {c.labelKey ? t(`clients.${c.labelKey}`) : c.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {method === 'oauth'
          ? MCP_OAUTH_CLIENTS.map((c) => (
              <TabsContent key={c.label} value={c.label}>
                <McpClientSteps client={c} />
              </TabsContent>
            ))
          : MCP_KEY_CLIENTS.map((c) => (
              <TabsContent key={c.label} value={c.label} className="space-y-2">
                {(c.file || c.noteKey) && (
                  <p className="text-sm text-muted-foreground">
                    {c.file && (
                      <>
                        {t.rich('addToFile', {
                          file: c.file,
                          code: (chunks) => <code className="font-mono text-xs">{chunks}</code>,
                        })}
                        {c.noteKey ? '. ' : ''}
                      </>
                    )}
                    {c.noteKey && t(c.noteKey, { apiKey: API_KEY_PLACEHOLDER })}
                  </p>
                )}
                <CodeBlock code={c.code} />
              </TabsContent>
            ))}
      </Tabs>
    </SettingsCard>
  );
}
