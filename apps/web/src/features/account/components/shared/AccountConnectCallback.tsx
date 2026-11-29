'use client';

import { useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import type { UseMutationResult } from '@tanstack/react-query';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import BrandCardPage from '@/components/common/page/BrandCardPage';
import { Button } from '@/components/ui/button';
import { connectReturnPath } from '../../utils/connectReturn';

export interface AccountConnectCallbackText {
  title: string;
  connecting: string;
  connected: string;
  failed: string;
  cancelled: string;
  back: string;
}

// Where a service sends the user back after its sign-in. It hands the code to the api and
// returns the user to the account page they started on.
export default function AccountConnectCallback({
  complete,
  text,
}: {
  complete: UseMutationResult<void, Error, { code: string; state: string }>;
  text: AccountConnectCallbackText;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const code = params.get('code');
  const state = params.get('state');
  // The code is good for one exchange, and a dev render runs the effect twice.
  const sent = useRef(false);
  useDocumentTitle(text.title);

  useEffect(() => {
    if (!code || !state || sent.current) return;
    sent.current = true;
    complete.mutate(
      { code, state },
      {
        onSuccess: () => {
          toast.success(text.connected);
          router.replace(connectReturnPath());
        },
      },
    );
  }, [code, state, complete, router, text.connected]);

  // The service sends no code when the user cancels on its consent screen.
  const cancelled = !code || !state;
  const failed = cancelled || complete.isError;
  const message = cancelled ? text.cancelled : complete.error?.message;

  return (
    <BrandCardPage>
      <div className="flex flex-col items-center gap-4 p-6 text-center md:p-8">
        <h1 className="text-2xl font-bold">{failed ? text.failed : text.connecting}</h1>
        {failed && (
          <>
            <p className="text-sm text-balance text-muted-foreground">{message}</p>
            <Button variant="ghost" onClick={() => router.replace(connectReturnPath())}>
              {text.back}
            </Button>
          </>
        )}
      </div>
    </BrandCardPage>
  );
}
