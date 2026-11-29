'use client';

import { useState } from 'react';
import type { DiscordApp, DiscordAppPatch } from '@/lib/api/endpoints/discord';

export interface DiscordAppForm {
  botToken: string;
  setBotToken: (v: string) => void;
  clientSecret: string;
  setClientSecret: (v: string) => void;
  // Both parts are either stored or typed in, so the application can be turned on.
  complete: boolean;
  dirty: boolean;
  // What changed: a secret goes only when typed in, so a masked field keeps its value.
  patch: DiscordAppPatch;
  reset: () => void;
}

// The fields of a Discord application, shared by the instance application in god mode and
// a workspace's own.
export function useDiscordAppForm(app: DiscordApp): DiscordAppForm {
  const [botToken, setBotToken] = useState('');
  const [clientSecret, setClientSecret] = useState('');

  const patch: DiscordAppPatch = {
    ...(botToken.trim() && { botToken: botToken.trim() }),
    ...(clientSecret.trim() && { clientSecret: clientSecret.trim() }),
  };
  const complete =
    (app.hasBotToken || botToken.trim() !== '') &&
    (app.hasClientSecret || clientSecret.trim() !== '');

  return {
    botToken,
    setBotToken,
    clientSecret,
    setClientSecret,
    complete,
    dirty: Object.keys(patch).length > 0,
    patch,
    reset: () => {
      setBotToken('');
      setClientSecret('');
    },
  };
}
