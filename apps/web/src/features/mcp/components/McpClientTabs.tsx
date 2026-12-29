'use client';

import { useTranslations } from 'next-intl';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MCP_CLIENTS, type McpMethod } from '../utils/clients';
import McpClientIcon from './McpClientIcon';
import McpClientSetup from './McpClientSetup';

export default function McpClientTabs({
  method,
  clientId,
  onClientChange,
}: {
  method: McpMethod;
  clientId: string | null;
  onClientChange: (clientId: string) => void;
}) {
  const t = useTranslations('mcp');
  const clients = MCP_CLIENTS[method];
  const active = clients.find((client) => client.id === clientId) ?? clients[0]!;

  return (
    <Tabs value={active.id} onValueChange={onClientChange} className="gap-4">
      <TabsList
        aria-label={t('clientTabsAria')}
        className="h-auto w-full flex-wrap justify-start gap-0.5 bg-transparent p-0"
      >
        {clients.map((client) => (
          <TabsTrigger
            key={client.id}
            value={client.id}
            className="h-9 flex-none gap-1 text-[13px] text-muted-foreground data-[state=active]:bg-muted data-[state=active]:shadow-none dark:data-[state=active]:bg-muted"
          >
            {client.icon && <McpClientIcon name={client.icon} />}
            {client.tabLabel ?? client.label ?? t('clients.other')}
          </TabsTrigger>
        ))}
      </TabsList>
      {clients.map((client) => (
        <TabsContent key={client.id} value={client.id}>
          <McpClientSetup client={client} method={method} />
        </TabsContent>
      ))}
    </Tabs>
  );
}
