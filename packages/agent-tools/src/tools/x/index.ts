import type { Integration } from '../../types';
import { xPost } from './post';
import { xDeletePost } from './delete';
import { xGetProfile, xGetUser } from './profile';
import { xGetPost } from './get-post';
import { xListPosts, xListMentions, xHomeTimeline } from './timelines';
import { xSearch } from './search';
import { xLike, xRepost } from './interactions';
import { xIcon } from './icon';
import { verifyX } from './verify';

const KEYS_HELP =
  'In the [X Developer Console](https://console.x.com), open your app and its **Keys and tokens** page.';

export const x: Integration = {
  key: 'x',
  label: 'X',
  description: 'Publishes posts and replies, reads mentions and searches posts on X (Twitter).',
  icon: xIcon,
  website: 'https://x.com',
  credentialSchema: [
    {
      key: 'apiKey',
      label: 'Consumer key',
      type: 'secret',
      required: true,
      help: `${KEYS_HELP} Copy the Consumer Key.`,
    },
    {
      key: 'apiKeySecret',
      label: 'Consumer secret',
      type: 'secret',
      required: true,
      help: `${KEYS_HELP} Copy the Consumer Secret.`,
    },
    {
      key: 'accessToken',
      label: 'Access token',
      type: 'secret',
      required: true,
      help:
        `${KEYS_HELP} Generate the access token and secret. They belong to the X account that owns the app, and the agent posts as that account.\n\n` +
        'To publish, set the app permissions to **Read and write** in its user authentication settings first. A token generated before that change can only read.',
    },
    {
      key: 'accessTokenSecret',
      label: 'Access token secret',
      type: 'secret',
      required: true,
      help: `${KEYS_HELP} It is shown together with the access token.`,
    },
  ],
  verify: verifyX,
  tools: [
    xPost,
    xDeletePost,
    xLike,
    xRepost,
    xGetProfile,
    xGetUser,
    xGetPost,
    xListPosts,
    xListMentions,
    xHomeTimeline,
    xSearch,
  ],
};
