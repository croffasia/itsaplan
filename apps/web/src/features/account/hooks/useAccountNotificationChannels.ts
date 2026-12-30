'use client';

import type { ProjectNotificationPreferences } from '@/lib/api/endpoints/notificationPreferences';
import { usePushConfigQuery, usePushDevicesQuery } from '../services/push.service';
import { useDiscordAccountQuery } from '../services/discord.service';
import { useSlackAccountsQuery } from '../services/slack.service';
import { useTelegramAccountsQuery } from '../services/telegram.service';
import type { NotificationChannel } from '../utils/notificationEvents';

// The channels that reach the user: email while one of their projects sends it, the rest while
// they are connected. Email reaches only a project with an email provider, Telegram only through
// the bot the project sends through, Slack only in the Slack workspace it sends to, Discord only
// a project that sends to Discord.
export function useAccountNotificationChannels(projects: ProjectNotificationPreferences[]) {
  const telegram = useTelegramAccountsQuery();
  const slack = useSlackAccountsQuery();
  const discord = useDiscordAccountQuery();
  const push = usePushConfigQuery();
  const pushOn = push.data?.enabled === true;
  const devices = usePushDevicesQuery(pushOn);

  const telegramBots = (telegram.data ?? []).flatMap((account) =>
    account.link ? [account.bot] : [],
  );
  const slackTeamIds = (slack.data ?? []).flatMap((account) =>
    account.link && account.available ? [account.slackTeamId] : [],
  );
  const channels: NotificationChannel[] = projects.some((p) => p.email) ? ['email'] : [];
  if (telegramBots.length > 0) channels.push('telegram');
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
    channelsOf: ({
      telegramBot,
      slackTeamId,
      discord: sendsToDiscord,
      email: sendsEmail,
    }: ProjectNotificationPreferences) =>
      channels.filter((channel) => {
        if (channel === 'email') return sendsEmail;
        if (channel === 'telegram')
          return telegramBot !== null && telegramBots.includes(telegramBot);
        if (channel === 'slack') return slackTeamId !== null && slackTeamIds.includes(slackTeamId);
        if (channel === 'discord') return sendsToDiscord;
        return true;
      }),
  };
}
