'use client';

import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { qk } from '@/services/queryKeys';
import { useAuthConfigQuery } from '@/services/authConfig.service';
import {
  accountInfo,
  linkSocial,
  listAccounts,
  requestPasswordReset,
  unlinkAccount,
} from '@/lib/auth-client';

// Data for the Accounts page: the sign-in providers connected to the account, read
// and changed through better-auth (so its baseURL and the session cookie are reused).

// One sign-in provider connected to the account, as better-auth reports it.
export interface LinkedAccount {
  id: string;
  providerId: string;
  accountId: string;
}

export function useLinkedAccountsQuery() {
  const t = useTranslations('account.accounts');
  return useQuery({
    queryKey: qk.linkedAccounts,
    queryFn: async (): Promise<LinkedAccount[]> => {
      const { data, error } = await listAccounts();
      if (error) throw new Error(error.message ?? t('loadFailed'));
      return (data ?? []) as LinkedAccount[];
    },
  });
}

// The address of a connected provider account. better-auth reads it from the id token the
// provider issued when the account was connected; no address is stored of our own. Null
// when the provider reports none, and the page then says only that it is connected.
export function useLinkedAccountEmail(id: string | undefined) {
  return useQuery({
    queryKey: qk.linkedAccountInfo(id ?? ''),
    enabled: id !== undefined,
    queryFn: async () => {
      const { data } = await accountInfo({ query: { accountId: id ?? '' } });
      return data?.user.email ?? null;
    },
    retry: false,
  });
}

// Sends the browser to Google and back. The callback returns to this page, so the
// user lands where they started with the new connection visible.
export async function connectGoogle(connectFailed: string): Promise<void> {
  const { error } = await linkSocial({
    provider: 'google',
    callbackURL: `${window.location.origin}/account/accounts`,
  });
  if (error) throw new Error(error.message ?? connectFailed);
}

export function useDisconnectProvider() {
  const t = useTranslations('account.accounts');
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { providerId: string; accountId: string }) => {
      const { error } = await unlinkAccount(input);
      if (error) throw new Error(error.message ?? t('disconnectFailed'));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.linkedAccounts }),
  });
}

// Mails the account a link to set its password. better-auth's reset creates the password
// when the account has none. The reset screen signs back in with it, since the reset ends
// every session of the account.
export function useSendSetPasswordLink() {
  const t = useTranslations('account.accounts');
  return useMutation({
    mutationFn: async (email: string) => {
      const { error } = await requestPasswordReset({
        email,
        redirectTo: `${window.location.origin}/reset-password?email=${encodeURIComponent(email)}`,
      });
      if (error) throw new Error(error.message ?? t('setPasswordLinkFailed'));
    },
  });
}

// Whether this instance offers Google at all. The page hides the provider entirely
// when an administrator has not configured it, rather than showing a button that
// fails at Google.
export function useGoogleAvailable(): boolean {
  return useAuthConfigQuery().data?.google ?? false;
}

// The password credential counts as a sign-in method, so disconnecting the last
// social provider is only safe when one exists. better-auth reports it as an account
// with providerId 'credential'.
export function hasPasswordCredential(accounts: LinkedAccount[]): boolean {
  return accounts.some((a) => a.providerId === 'credential');
}
