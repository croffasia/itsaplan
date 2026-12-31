import { z } from 'zod';
import type { CustomToolEntry, ToolConfig } from '../../types';
import { authorUrn, liRequest, postUrl } from './client';
import { uploadDocument, uploadImages, uploadVideo } from './media';
import { littleText, postText } from './text';

const RETRY =
  'If the call fails without an answer from LinkedIn, the post may already be there: ask a person to look on LinkedIn before you try again.';
const FILE_URL = 'a public one, or that of a file attached to a work item';

const titleText = z.string().trim().min(1).max(400);

const altText = z
  .string()
  .max(4000)
  .optional()
  .describe('What the image shows, for people who use a screen reader.');

interface PostImage {
  url: string;
  altText?: string;
}

interface PostLink {
  url: string;
  title: string;
  description?: string;
  imageUrl?: string;
}

async function createPost(credential: ToolConfig, author: string, text: unknown, content?: object) {
  const res = await liRequest(credential, 'POST', 'posts', {
    body: {
      author,
      commentary: littleText(text),
      visibility: 'PUBLIC',
      distribution: {
        feedDistribution: 'MAIN_FEED',
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      content,
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    },
  });
  const id = res.headers.get('x-restli-id')!;
  return { id, url: postUrl(id) };
}

// No scopes on the post tools: a member's token needs w_member_social, and a Page's token
// w_organization_social.
export const linkedinPublishPost: CustomToolEntry = {
  key: 'linkedin_publish_post',
  effect: 'send',
  group: 'Publishing',
  label: 'LinkedIn Publish Post',
  description: `Publish a post on LinkedIn: text, text with a link preview, or text with up to 20 images. Returns the post id and its URL. Keep the id: you need it to edit, comment on or delete the post. ${RETRY}`,
  inputSchema: z.object({
    text: postText,
    link: z
      .object({
        url: z.string().url(),
        title: titleText.describe('Title of the preview. LinkedIn does not read it from the page.'),
        description: z.string().max(4000).optional(),
        imageUrl: z
          .string()
          .url()
          .optional()
          .describe(`URL of the preview image: ${FILE_URL}. JPG, PNG or GIF, up to 20 MB.`),
      })
      .optional()
      .describe('Link to show as a preview under the text. Cannot be combined with images.'),
    images: z
      .array(
        z.object({
          url: z
            .string()
            .url()
            .describe(`URL of the image: ${FILE_URL}. JPG, PNG or GIF, up to 20 MB.`),
          altText,
        }),
      )
      .max(20)
      .optional(),
  }),
  execute: async (credential, input) => {
    const link = input.link as PostLink | undefined;
    const images = (input.images as PostImage[] | undefined) ?? [];
    if (link && images.length) {
      throw new Error('LinkedIn shows either a link preview or images. Put the URL into the text.');
    }
    const author = await authorUrn(credential);
    if (link) {
      const { url, title, description, imageUrl } = link;
      const [thumbnail] = await uploadImages(credential, author, imageUrl ? [imageUrl] : []);
      return createPost(credential, author, input.text, {
        article: { source: url, title, description, thumbnail },
      });
    }
    if (!images.length) return createPost(credential, author, input.text);
    const ids = await uploadImages(
      credential,
      author,
      images.map((image) => image.url),
    );
    const uploaded = images.map(({ altText }, i) => ({ id: ids[i], altText }));
    return createPost(
      credential,
      author,
      input.text,
      uploaded.length === 1 ? { media: uploaded[0] } : { multiImage: { images: uploaded } },
    );
  },
};

export const linkedinPublishVideo: CustomToolEntry = {
  key: 'linkedin_publish_video',
  effect: 'send',
  group: 'Publishing',
  label: 'LinkedIn Publish Video',
  description: `Publish a post with a video on LinkedIn. The video is MP4, from 3 seconds to 30 minutes long and up to 500 MB. LinkedIn processes it after this call, so the post can show up a few minutes later. Returns the post id and its URL. ${RETRY}`,
  inputSchema: z.object({
    text: postText,
    videoUrl: z.string().url().describe(`URL of the video: ${FILE_URL}.`),
    title: titleText.describe('Title of the video.'),
  }),
  execute: async (credential, input) => {
    const author = await authorUrn(credential);
    const id = await uploadVideo(credential, author, String(input.videoUrl));
    return createPost(credential, author, input.text, { media: { id, title: input.title } });
  },
};

export const linkedinPublishDocument: CustomToolEntry = {
  key: 'linkedin_publish_document',
  effect: 'send',
  group: 'Publishing',
  label: 'LinkedIn Publish Document',
  description: `Publish a post with a document on LinkedIn, which shows its pages as a carousel to swipe through. PDF, Word or PowerPoint, up to 100 MB and 300 pages. Returns the post id and its URL. ${RETRY}`,
  inputSchema: z.object({
    text: postText,
    documentUrl: z.string().url().describe(`URL of the document: ${FILE_URL}.`),
    title: titleText.describe('Title of the document, shown over its pages.'),
  }),
  execute: async (credential, input) => {
    const author = await authorUrn(credential);
    const id = await uploadDocument(credential, author, String(input.documentUrl));
    return createPost(credential, author, input.text, { media: { id, title: input.title } });
  },
};
