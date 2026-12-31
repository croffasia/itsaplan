import type { Integration } from '../../types';
import { youtubeAnalytics } from './analytics';
import { youtubeGetCaptions, youtubeListCaptions, youtubeUploadCaptions } from './captions';
import {
  youtubeAddComment,
  youtubeListComments,
  youtubeListReplies,
  youtubeModerateComments,
  youtubeReplyToComment,
} from './comments';
import { youtubeIcon } from './icon';
import {
  youtubeAddToPlaylist,
  youtubeCreatePlaylist,
  youtubeListPlaylists,
  youtubeListPlaylistVideos,
  youtubeRemoveFromPlaylist,
  youtubeUpdatePlaylist,
} from './playlists';
import { youtubePublishVideo } from './publish';
import { youtubeSearch } from './search';
import { youtubeSetThumbnail } from './thumbnail';
import { youtubeUpdateVideo } from './update';
import { youtubeUploadVideo } from './upload';
import { verifyYouTube } from './verify';
import { youtubeDeleteVideo, youtubeGetVideo, youtubeListVideos } from './videos';

export const youtube: Integration = {
  key: 'youtube',
  label: 'YouTube',
  description:
    'Publishes videos on a YouTube channel and works with its comments, playlists, captions and analytics.',
  icon: youtubeIcon,
  website: 'https://www.youtube.com',
  credentialSchema: [
    {
      key: 'clientId',
      label: 'Client ID',
      type: 'string',
      required: true,
      placeholder: '1234567890-abc.apps.googleusercontent.com',
      help:
        '1. Sign in to Google with the account that owns the channel and open the [Personal mode page](https://console.cloud.google.com/auth/overview/personal).\n' +
        '2. Select **Web application** and add the redirect URI `https://developers.google.com/oauthplayground`.\n' +
        '3. Click **Continue** and copy the client ID and the client secret. Google shows the secret only once.\n' +
        '4. In the same project, turn on the [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) and, for analytics, the [YouTube Analytics API](https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com).\n\n' +
        'Personal mode creates a new Google Cloud project. To use a project you already have, create a **Web application** client in it with the same redirect URI and check **Use this client for an AI-powered agent**. If its audience is External, publish the app: in Testing, the refresh token expires after 7 days. To publish, Google needs a home page and a privacy policy link.',
    },
    {
      key: 'clientSecret',
      label: 'Client secret',
      type: 'secret',
      required: true,
      help: 'Google shows it only once, right after you create the client. It can take a minute to appear. Copy it before you close the window.',
    },
    {
      key: 'refreshToken',
      label: 'Refresh token',
      type: 'secret',
      required: true,
      help:
        '1. Open the [OAuth 2.0 Playground](https://developers.google.com/oauthplayground), click the gear icon and check **Use your own OAuth credentials**. Enter your client ID and client secret. Set **Access type** to **Offline**.\n' +
        '2. In Step 1, enter these scopes in one line and click **Authorize APIs**: `https://www.googleapis.com/auth/youtube.force-ssl https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.readonly`. The last two are only for analytics. Choose the account that owns the channel.\n' +
        '3. In Step 2, click **Exchange authorization code for tokens** and copy the refresh token.',
    },
  ],
  verify: verifyYouTube,
  tools: [
    youtubeUploadVideo,
    youtubeSetThumbnail,
    youtubePublishVideo,
    youtubeUpdateVideo,
    youtubeGetVideo,
    youtubeListVideos,
    youtubeDeleteVideo,
    youtubeListComments,
    youtubeListReplies,
    youtubeAddComment,
    youtubeReplyToComment,
    youtubeModerateComments,
    youtubeListPlaylists,
    youtubeListPlaylistVideos,
    youtubeCreatePlaylist,
    youtubeUpdatePlaylist,
    youtubeAddToPlaylist,
    youtubeRemoveFromPlaylist,
    youtubeListCaptions,
    youtubeGetCaptions,
    youtubeUploadCaptions,
    youtubeSearch,
    youtubeAnalytics,
  ],
};
