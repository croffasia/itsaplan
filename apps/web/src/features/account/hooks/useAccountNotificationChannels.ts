'use client';

import type { ProjectNotificationPreferences } from '@/lib/api/endpoints/notificationPreferences';
import { usePushConfigQuery, usePushDevicesQuery } from '../services/push.service';
import { useDiscordAccountQuery } from '../services/discord.service';
import { useSlackAccountsQuery } from '../services/slack.service';
import { useTelegramAccountQuery } from '../services/telegram.service';
import type { NotificationChannel } from '../utils/notificationEvents';

// The channels that reach the user: email always, the rest while they are connected. Slack
// reaches a project only in the Slack workspace the project sends to, Discord only a project
// that sends to Discord.
export function useAccountNotificationChannels() {
  const telegram = useTelegramAccountQuery();
  const slack = useSlackAccountsQuery();
  const discord = useDiscordAccountQuery();
  const push = usePushConfigQuery();
  const pushOn = push.data?.enabled === true;
  const devices = usePushDevicesQuery(pushOn);

  const slackTeamIds = (slack.data ?? []).flatMap((account) =>
    account.link && account.available ? [account.slackTeamId] : [],
  );
  const channels: NotificationChannel[] = ['email'];
  if (telegram.data?.link) channels.push('telegram');
  if (slackTeamIds.length > 0) channels.push('slack');
  if (discord.data?.link && discord.data.available) channels.push('discord');
  if (pushOn && devices.data && devices.data.length > 0) channels.push('push');

  return {
    pending:
      telegram.isPending ||
      slack.isPending ||
      discord.isPending ||
      push.isPending ||
      (pushOn && devices.isPending),
    channels,
    channelsOf: ({ slackTeamId, discord: sendsToDiscord }: ProjectNotificationPreferences) =>
      channels.filter((channel) => {
        if (channel === 'slack') return slackTeamId !== null && slackTeamIds.includes(slackTeamId);
        if (channel === 'discord') return sendsToDiscord;
        return true;
      }),
  };
}
