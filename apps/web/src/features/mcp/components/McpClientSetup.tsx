'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useBrand } from '@/cloud';
import SettingsCard from '@/components/common/page/SettingsCard';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { API_KEY_PLACEHOLDER, type McpClient, type McpMethod } from '../utils/clients';
import McpClientSteps from './McpClientSteps';

export default function McpClientSetup({
  client,
  method,
}: {
  client: McpClient;
  method: McpMethod;
}) {
  const t = useTranslations('mcp');
  const app = useBrand().name;

  let intro: ReactNode = client.introKey && t(client.introKey);
  if (client.unreachable) intro = t('needsHttps', { app, client: client.label ?? '' });
  if (method === 'apiKey') {
    intro = t.rich('keyHint', {
      apiKey: API_KEY_PLACEHOLDER,
      link: (chunks) => (
        <Link
          href="/account/api-keys"
          className="font-medium text-foreground underline underline-offset-4"
        >
          {chunks}
        </Link>
      ),
      code: (chunks) => (
        <code dir="ltr" className="font-mono text-xs">
          {chunks}
        </code>
      ),
    });
  }

  const steps = <McpClientSteps steps={client.steps} />;
  const installLink = client.installLink?.(app);

  return (
    <SettingsCard className="space-y-5 p-5">
      <div className="space-y-1">
        <h4 className="font-medium">
          {client.label ? t('addTo', { app, client: client.label }) : t('addToOther', { app })}
        </h4>
        {intro && <p className="text-sm text-muted-foreground">{intro}</p>}
      </div>

      {!client.unreachable && (
        <>
          {installLink ? (
            <Collapsible className="space-y-3">
              <Button asChild>
                {/* An app link opened in a new tab would leave that tab blank. */}
                <a
                  href={installLink}
                  target={installLink.startsWith('https:') ? '_blank' : undefined}
                  rel="noreferrer"
                >
                  {t('addButton', { client: client.label ?? '' })}
                  <ArrowUpRight />
                </a>
              </Button>
              <CollapsibleTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="group -ms-2.5 flex text-muted-foreground"
                >
                  {t('manual')}
                  <ChevronDown className="transition-transform group-data-[state=open]:rotate-180" />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent>{steps}</CollapsibleContent>
            </Collapsible>
          ) : (
            steps
          )}
          {client.noteKey && <p className="text-xs text-muted-foreground">{t(client.noteKey)}</p>}
        </>
      )}
    </SettingsCard>
  );
}
