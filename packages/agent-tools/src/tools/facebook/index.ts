import type { Integration } from '../../types';
import {
  facebookAddComment,
  facebookDeleteComment,
  facebookHideComment,
  facebookListComments,
} from './comments';
import { facebookIcon } from './icon';
import { facebookPageInsights, facebookPostInsights, facebookVideoInsights } from './insights';
import { facebookGetPage } from './page';
import {
  facebookDeletePost,
  facebookGetPost,
  facebookListPosts,
  facebookUpdatePost,
} from './posts';
import { facebookPublishPost, facebookPublishReel, facebookPublishVideo } from './publish';
import { verifyFacebook } from './verify';
import { facebookDeleteVideo, facebookGetVideo, facebookListReels } from './videos';

export const facebook: Integration = {
  key: 'facebook',
  label: 'Facebook',
  description:
    'Publishes posts, videos and reels on a Facebook Page, answers comments and reads statistics.',
  icon: facebookIcon,
  website: 'https://www.facebook.com',
  credentialSchema: [
    {
      key: 'pageAccessToken',
      label: 'Page access token',
      type: 'secret',
      required: true,
      placeholder: 'EAA...',
      help:
        '1. With the Facebook account that manages the Page, [create an app](https://developers.facebook.com/apps/creation/) with the use case **Manage everything on your Page**.\n' +
        '2. Open the use case and add these permissions: `pages_read_engagement`, `pages_read_user_content`, `pages_manage_posts`, `pages_manage_engagement` and, for statistics, `read_insights`.\n' +
        '3. Select **Publish** in the menu and publish the app. Until then, only people with a role on the app see its posts. Facebook asks for a privacy policy URL.\n' +
        '4. Open the [Graph API Explorer](https://developers.facebook.com/tools/explorer), select the app, add the same permissions and `pages_show_list`, and click **Generate Access Token**. Choose your Page.\n' +
        '5. Paste the token into the [Access Token Debugger](https://developers.facebook.com/tools/debug/accesstoken), click **Debug**, then **Extend Access Token**, and copy the new token.\n' +
        '6. Back in the Explorer, replace the token with the new one, enter `me/accounts` and click **Submit**. Copy the `access_token` of your Page.\n\n' +
        'This token has no expiry date. Facebook cancels it if you change your password or lose access to the Page. The app needs no App Review while only people with a role on it create tokens.',
    },
  ],
  verify: verifyFacebook,
  tools: [
    facebookGetPage,
    facebookPublishPost,
    facebookPublishVideo,
    facebookPublishReel,
    facebookListPosts,
    facebookGetPost,
    facebookUpdatePost,
    facebookDeletePost,
    facebookListReels,
    facebookGetVideo,
    facebookDeleteVideo,
    facebookListComments,
    facebookAddComment,
    facebookHideComment,
    facebookDeleteComment,
    facebookPageInsights,
    facebookPostInsights,
    facebookVideoInsights,
  ],
};
