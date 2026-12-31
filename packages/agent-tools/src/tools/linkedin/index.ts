import type { Integration } from '../../types';
import { linkedinAddComment, linkedinDeleteComment, linkedinListComments } from './comments';
import { linkedinIcon } from './icon';
import { linkedinPageInsights, linkedinPostInsights } from './insights';
import {
  linkedinDeletePost,
  linkedinGetPost,
  linkedinListPosts,
  linkedinUpdatePost,
} from './posts';
import { linkedinPublishDocument, linkedinPublishPost, linkedinPublishVideo } from './publish';
import { verifyLinkedin } from './verify';

export const linkedin: Integration = {
  key: 'linkedin',
  label: 'LinkedIn',
  description:
    'Publishes posts, videos and documents on LinkedIn, answers comments and reads statistics.',
  icon: linkedinIcon,
  website: 'https://www.linkedin.com',
  credentialSchema: [
    {
      key: 'accessToken',
      label: 'Access token',
      type: 'secret',
      required: true,
      help:
        '1. [Create an app](https://www.linkedin.com/developers/apps/new). LinkedIn links it to a company Page for good: choose yours, or create one from the same form.\n' +
        '2. On the **Products** tab, request access:\n' +
        '    - To publish as yourself: **Share on LinkedIn** and **Sign In with LinkedIn using OpenID Connect**.\n' +
        '    - To publish as a company Page: **Community Management API**, in an app without other products. LinkedIn reviews the request and accepts registered companies only.\n' +
        '3. Open the [token generator](https://www.linkedin.com/developers/tools/oauth/token-generator), select the app and the permissions:\n' +
        '    - As yourself: `openid`, `profile`, `w_member_social`.\n' +
        '    - As a Page: `w_organization_social`, `r_organization_social`, `w_organization_social_feed`, `r_organization_social_feed`, `rw_organization_admin`.\n' +
        '4. Click **Request access token**, sign in, for a Page as its super admin, and copy the token.\n\n' +
        'The token works for 60 days. Then create a new one and save it here.',
    },
    {
      key: 'pageId',
      label: 'Page ID',
      type: 'string',
      required: false,
      placeholder: '12345678',
      help: 'Fill it in to publish as a company Page. It is the number in the address of the Page when you open it as an admin: linkedin.com/company/**12345678**/admin. On LinkedIn, comments, statistics and reading posts work only for a Page.',
    },
  ],
  verify: verifyLinkedin,
  tools: [
    linkedinPublishPost,
    linkedinPublishVideo,
    linkedinPublishDocument,
    linkedinListPosts,
    linkedinGetPost,
    linkedinUpdatePost,
    linkedinDeletePost,
    linkedinListComments,
    linkedinAddComment,
    linkedinDeleteComment,
    linkedinPageInsights,
    linkedinPostInsights,
  ],
};
