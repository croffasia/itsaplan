'use client';

import { useState } from 'react';
import { ArrowUpRight, Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { MCP_URL } from '../utils/clients';
import { copyText } from '@/utils/clipboard';

export default function McpCopyUrlLink({ href, label }: { href: string; label: string }) {
  const t = useTranslations('mcp');
  const [copied, setCopied] = useState(false);

  async function copy() {
    // A failed copy stays silent: the server URL below the steps has its own copy button.
    if (!(await copyText(MCP_URL))) return;
    setCopied(true);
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
