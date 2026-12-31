import { z } from 'zod';
import { ytRequest } from './client';

export interface VideoStatus {
  privacyStatus?: string;
  publishAt?: string;
  uploadStatus?: string;
  failureReason?: string;
  rejectionReason?: string;
  license?: string;
  embeddable?: boolean;
  publicStatsViewable?: boolean;
  madeForKids?: boolean;
}

export interface Video {
  id: string;
  snippet?: {
    title?: string;
    description?: string;
    tags?: string[];
    categoryId?: string;
    defaultAudioLanguage?: string;
    publishedAt?: string;
    channelId?: string;
    channelTitle?: string;
  };
  status?: VideoStatus;
  contentDetails?: { duration?: string };
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
  processingDetails?: { processingStatus?: string; processingFailureReason?: string };
}

export const videoId = z
  .string()
  .regex(/^[\w-]{11}$/, 'A YouTube video id has 11 characters: letters, digits, "-" and "_".')
  .describe('Id of the video.');

export const visibility = z
  .enum(['public', 'unlisted', 'private'])
  .describe('public: everyone. unlisted: anyone with the link. private: only the channel.');

export const languageTag = z
  .string()
  .regex(/^[A-Za-z]{2,3}(-[A-Za-z0-9]+)*$/, 'Use a tag such as "en".');

export const noAngleBrackets = /^[^<>]*$/;

// What a person fills in for a video, on upload and in a later edit.
export const videoFields = {
  title: z
    .string()
    .min(1)
    .max(100)
    .regex(noAngleBrackets, 'YouTube does not allow < and > in a title.')
    .describe('Title, up to 100 characters, without < and >.'),
  description: z
    .string()
    .max(5000)
    .regex(noAngleBrackets, 'YouTube does not allow < and > in a description.')
    .describe(
      'Description, up to 5000 characters, without < and >. Timestamps that start at 00:00 make chapters.',
    ),
  tags: z.array(z.string().min(1).max(100)).describe('Keyword tags, up to 500 characters in all.'),
  categoryId: z
    .string()
    .regex(/^\d+$/, 'categoryId is a number, such as "28".')
    .describe(
      'Category: 1 Film & Animation, 2 Autos & Vehicles, 10 Music, 15 Pets & Animals, 17 Sports, 19 Travel & Events, 20 Gaming, 22 People & Blogs, 23 Comedy, 24 Entertainment, 25 News & Politics, 26 Howto & Style, 27 Education, 28 Science & Technology, 29 Nonprofits & Activism.',
    ),
  audioLanguage: languageTag.describe('Language spoken in the video, such as "de" or "pt-BR".'),
  madeForKids: z
    .boolean()
    .describe(
      'Whether the video is made for kids. The channel owner has to declare it for every video.',
    ),
  containsSyntheticMedia: z
    .boolean()
    .describe(
      'Set true to disclose realistic content that was altered or made with AI: a real person says or does what they did not, footage of a real event or place is altered, or a realistic scene never happened.',
    ),
};

// Up to 50 videos in the order of their ids. One that is deleted or hidden from this channel is
// left out.
export async function readVideos(token: string, ids: string[], part: string): Promise<Video[]> {
  if (ids.length === 0) return [];
  const { items = [] } = await ytRequest<{ items?: Video[] }>(token, 'GET', 'videos', {
    part,
    id: ids.join(','),
  });
  const byId = new Map(items.map((video) => [video.id, video]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function readVideo(token: string, id: string, part: string): Promise<Video> {
  const [video] = await readVideos(token, [id], part);
  if (!video) throw new Error(`YouTube has no video ${id}, or this channel cannot see it.`);
  return video;
}

// videos.update resets these when a sent part leaves them out, so an update sends them back.
export function writableStatus(status: VideoStatus = {}): VideoStatus {
  const { publishAt, license, embeddable, publicStatsViewable } = status;
  // YouTube publishes a private video at once when it gets a time that has passed.
  const isAhead = publishAt !== undefined && Date.parse(publishAt) > Date.now();
  return {
    publishAt: isAhead ? publishAt : undefined,
    license,
    embeddable,
    publicStatsViewable,
  };
}

export function updateVideo(token: string, video: Video): Promise<Video> {
  const part = Object.keys(video)
    .filter((key) => key !== 'id')
    .join(',');
  return ytRequest<Video>(token, 'PUT', 'videos', { part }, video);
}

export function videoUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

export function summary({ id, snippet, status, contentDetails, statistics }: Video) {
  return {
    id,
    url: videoUrl(id),
    title: snippet?.title,
    visibility: status?.privacyStatus,
    publishAt: status?.publishAt,
    publishedAt: snippet?.publishedAt,
    uploadStatus: status?.uploadStatus,
    failureReason: status?.failureReason,
    rejectionReason: status?.rejectionReason,
    duration: contentDetails?.duration,
    audioLanguage: snippet?.defaultAudioLanguage,
    views: statistics?.viewCount,
    likes: statistics?.likeCount,
    comments: statistics?.commentCount,
  };
}
