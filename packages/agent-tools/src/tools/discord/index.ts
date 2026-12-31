import type { Integration } from '../../types';
import { discordSendMessage } from './send-message';
import { discordListServers } from './list-servers';
import { discordListChannels } from './list-channels';
import { discordGetMessages } from './get-messages';
import { discordCreateThread } from './create-thread';
import { discordAddReaction } from './add-reaction';
import { discordFindMember } from './find-member';
import { discordIcon } from './icon';
import { verifyDiscord } from './verify';

// Discord: the bot of a Discord application. One credential is one bot, which works in
// every server it was added to.
export const discord: Integration = {
  key: 'discord',
  label: 'Discord',
  description: 'Posts and reads messages on Discord servers through your bot.',
  credentialSchema: [
    {
      key: 'botToken',
      label: 'Bot token',
      type: 'secret',
      required: true,
      help: 'The token from Bot → Reset Token of your application at [discord.com/developers/applications](https://discord.com/developers/applications). Add the bot to your server with the permissions listed by the tools you use. To read what people write, turn on Message Content Intent on the same Bot page: without it the bot reads only its own messages, direct messages and messages that mention it.',
    },
    {
      key: 'defaultChannelId',
      label: 'Default channel ID',
      type: 'string',
      required: false,
      placeholder: '123456789012345678',
      help: 'Where discord_send_message posts when the agent names no channel or person. Reading messages and starting a thread always name their channel. In Discord, turn on Developer Mode in Settings → Advanced, then right-click the channel → Copy Channel ID.',
    },
  ],
  icon: discordIcon,
  website: 'https://discord.com',
  verify: verifyDiscord,
  tools: [
    discordSendMessage,
    discordListServers,
    discordListChannels,
    discordGetMessages,
    discordCreateThread,
    discordAddReaction,
    discordFindMember,
  ],
};
