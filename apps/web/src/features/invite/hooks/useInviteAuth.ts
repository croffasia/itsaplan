'use client';

import { useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRefusalMessage } from '@/hooks/useRefusalMessage';
import { projectPath, projectRefOf } from '@/utils/paths';
import { useRedirectError } from '@/features/auth/hooks/useRedirectError';
import { resendVerificationEmail } from '@/features/auth/services/auth.service';
import {
  InviteAuthError,
  isExistingAccountError,
  registerAndAccept,
  signInForInvite,
} from '../services/invite.service';

type Mode = 'register' | 'signin';

export function useInviteAuth(token: string, email: string, hasAccount: boolean) {
  const t = useTranslations('invite');
  const tRegister = useTranslations('auth.register');
  const refusalMessage = useRefusalMessage();
  const router = useRouter();
  const params = useSearchParams();
  const redirectError = useRedirectError()(params.get('error'));
  const returnTo = `/invite/${token}`;
  const [mode, setMode] = useState<Mode>(hasAccount ? 'signin' : 'register');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  // Use the provider error until the first action on this page.
  const [error, setError] = useState<string | null>();
  const [verification, setVerification] = useState<'unconfirmed' | 'resent' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<'auth' | 'resend' | null>(null);
  const isRegister = mode === 'register';

  function clearFeedback() {
    setError(null);
    setNotice(null);
    setVerification(null);
  }

  function switchMode(next: Mode) {
    setMode(next);
    clearFeedback();
    setConfirm('');
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    clearFeedback();
    if (isRegister && password !== confirm) {
      setError(t('passwordsDoNotMatch'));
      return;
    }
    setPending('auth');
    try {
      if (isRegister) {
        const result = await registerAndAccept({
          email,
          password,
          token,
          registerFailed: t('registerFailed'),
        });
        if (!result) {
          switchMode('signin');
          setPassword('');
          setNotice(tRegister('confirmDescription', { email }));
          setVerification('unconfirmed');
          setPending(null);
          return;
        }
        router.push(
          result.projectKey
            ? projectPath(result.workspaceSlug, projectRefOf(result.teamRef, result.projectKey))
            : '/',
        );
      } else {
        await signInForInvite({ email, password, signInFailed: t('signInFailed') });
      }
      router.refresh();
    } catch (err) {
      if (isRegister && isExistingAccountError(err)) {
        switchMode('signin');
        setNotice(t('existingAccountNotice'));
      } else {
        if (!isRegister && err instanceof InviteAuthError && err.code === 'EMAIL_NOT_VERIFIED') {
          setVerification('unconfirmed');
        }
        setError(refusalMessage(err));
      }
      setPending(null);
    }
  }

  async function signInOtherwise(start: () => Promise<void>, fallback?: string) {
    clearFeedback();
    setPending('auth');
    try {
      await start();
      router.refresh();
    } catch (err) {
      setError(refusalMessage(err, fallback));
    }
    setPending(null);
  }

  async function resend() {
    setError(null);
    setNotice(null);
    setPending('resend');
    try {
      await resendVerificationEmail(email, returnTo);
      setVerification('resent');
    } catch (err) {
      setError(refusalMessage(err));
    } finally {
      setPending(null);
    }
  }

  return {
    isRegister,
    switchMode,
    password,
    setPassword,
    confirm,
    setConfirm,
    error: error === undefined ? redirectError : error,
    notice,
    pending,
    verification,
    resend,
    returnTo,
    onSubmit,
    signInOtherwise,
  };
}
