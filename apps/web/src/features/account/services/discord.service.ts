import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  completeDiscordLink,
  getDiscordAccount,
  startDiscordLink,
  unlinkDiscordAccount,
  type DiscordAccount,
} from '@/lib/api/endpoints/discord';
import { qk } from '@/services/queryKeys';

// Whether Discord has a row for the user: a project of theirs sends to it, or the account
// is still connected.
export function discordOffered(account: DiscordAccount): boolean {
  return account.available || account.link !== null;
}

export function useDiscordAccountQuery() {
  return useQuery({ queryKey: qk.discordAccount, queryFn: () => getDiscordAccount() });
}

// Returns the Discord authorization address; the browser leaves for it.
export function useStartDiscordLink() {
  return useMutation({ mutationFn: startDiscordLink });
}

export function useDisconnectDiscord() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: unlinkDiscordAccount,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.discordAccount }),
  });
}

// The page Discord sends the user back to renders its own failure.
export function useCompleteDiscordLink() {
  return useMutation({
    mutationFn: completeDiscordLink,
    meta: { suppressErrorToast: true },
  });
}
