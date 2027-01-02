'use client';

import { useTranslations } from 'next-intl';
import AuthUnconfirmedNotice from '@/components/common/AuthUnconfirmedNotice';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useAuthConfig } from '@/services/authConfig.service';
import AuthLoginAlternatives from '@/features/auth/components/login/AuthLoginAlternatives';
import {
  signInWithGoogle,
  signInWithOidc,
  signInWithPasskey,
} from '@/features/auth/services/auth.service';
import { useInviteAuth } from '../hooks/useInviteAuth';

export default function InviteAuthForm({
  token,
  email,
  hasAccount,
}: {
  token: string;
  email: string;
  hasAccount: boolean;
}) {
  const t = useTranslations('invite');
  const tAuth = useTranslations('auth.errors');
  const tLogin = useTranslations('auth.login');
  const passwordEnabled = useAuthConfig()?.emailPassword !== false;
  const {
    isRegister,
    switchMode,
    password,
    setPassword,
    confirm,
    setConfirm,
    error,
    notice,
    pending: action,
    verification,
    resend,
    returnTo,
    onSubmit,
    signInOtherwise,
  } = useInviteAuth(token, email, hasAccount);

  const pending = action !== null;
  let submitLabel;
  if (isRegister) {
    submitLabel = pending ? t('registering') : t('register');
  } else {
    submitLabel = action === 'auth' ? t('signingIn') : t('signIn');
  }

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="invite-email">{t('emailLabel')}</FieldLabel>
          <Input id="invite-email" type="email" value={email} readOnly disabled />
          <FieldDescription>{t('emailHint')}</FieldDescription>
        </Field>

        {passwordEnabled && (
          <Field>
            <FieldLabel htmlFor="invite-password">{t('passwordLabel')}</FieldLabel>
            <Input
              id="invite-password"
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={pending}
            />
            {isRegister && <FieldDescription>{t('passwordHint')}</FieldDescription>}
          </Field>
        )}

        {passwordEnabled && isRegister && (
          <Field>
            <FieldLabel htmlFor="invite-confirm">{t('confirmPasswordLabel')}</FieldLabel>
            <Input
              id="invite-confirm"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              disabled={pending}
            />
          </Field>
        )}

        {notice && (
          <FieldDescription role="status" className="text-foreground">
            {notice}
          </FieldDescription>
        )}
        {error && <FieldError>{error}</FieldError>}
        {verification && (
          <AuthUnconfirmedNotice
            canResend
            pending={pending}
            resent={verification === 'resent'}
            onResend={resend}
          />
        )}

        {passwordEnabled && (
          <>
            <Field>
              <Button type="submit" disabled={pending}>
                {submitLabel}
              </Button>
            </Field>
            <FieldSeparator>{tLogin('or')}</FieldSeparator>
          </>
        )}

        <AuthLoginAlternatives
          pending={pending}
          email={email}
          onOidc={() => void signInOtherwise(() => signInWithOidc(returnTo, returnTo))}
          onGoogle={() => void signInOtherwise(() => signInWithGoogle(returnTo, returnTo))}
          onPasskey={() => void signInOtherwise(signInWithPasskey, tAuth('passkey'))}
        />

        {passwordEnabled && (
          <FieldDescription className="text-center">
            {isRegister ? t('haveAccount') : t('needAccount')}{' '}
            <button
              type="button"
              className="underline underline-offset-4"
              onClick={() => switchMode(isRegister ? 'signin' : 'register')}
              disabled={pending}
            >
              {isRegister ? t('switchToSignIn') : t('switchToRegister')}
            </button>
          </FieldDescription>
        )}
      </FieldGroup>
    </form>
  );
}
