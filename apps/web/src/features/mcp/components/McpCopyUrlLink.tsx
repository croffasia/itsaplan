'use client';

import { useState } from 'react';
import { ArrowUpRight, Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { MCP_URL } from '../utils/clients';

export default function McpCopyUrlLink({ href, label }: { href: string; label: string }) {
  const t = useTranslations('mcp');
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(MCP_URL);
      setCopied(true);
    } catch {
      // The clipboard can be blocked. The server URL below the steps has its own copy button.
    }
  }

  return (
    <Button asChild>
      <a href={href} target="_blank" rel="noreferrer" onClick={() => void copy()}>
        <span role="status">{copied ? t('urlCopied') : label}</span>
        {copied ? <Check /> : <ArrowUpRight />}
      </a>
    </Button>
  );
}
