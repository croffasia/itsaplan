import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { accessToken, YT_SCOPE, ytRequest } from './client';
import { pageOf, paging } from './paging';
import { noAngleBrackets, videoId, videoUrl, visibility } from './video';

interface Playlist {
  id: string;
  snippet?: { title?: string; description?: string; defaultLanguage?: string };
  status?: { privacyStatus?: string };
  contentDetails?: { itemCount?: number };
  localizations?: Record<string, unknown>;
}

interface PlaylistItem {
  id: string;
  snippet?: { title?: string; position?: number; resourceId?: { videoId?: string } };
  status?: { privacyStatus?: string };
}

const playlistId = z
  .string()
  .regex(/^[\w-]+$/, 'A YouTube playlist id has letters, digits, "-" and "_".')
  .describe('Id of the playlist.');

const playlistFields = {
  title: z
    .string()
    .min(1)
    .max(150)
    .regex(noAngleBrackets, 'YouTube does not allow < and > in a title.')
    .describe('Title, up to 150 characters, without < and >.'),
  description: z
    .string()
    .max(5000)
    .regex(noAngleBrackets, 'YouTube does not allow < and > in a description.')
    .describe('Description, up to 5000 characters, without < and >.'),
};

function playlistSummary({ id, snippet, status, contentDetails }: Playlist) {
  return {
    id,
    url: `https://www.youtube.com/playlist?list=${id}`,
    title: snippet?.title,
    description: snippet?.description,
    visibility: status?.privacyStatus,
    videoCount: contentDetails?.itemCount,
  };
}

function itemSummary({ id, snippet, status }: PlaylistItem) {
  const video = snippet?.resourceId?.videoId;
  return {
    itemId: id,
    videoId: video,
    url: video && videoUrl(video),
    title: snippet?.title,
    position: snippet?.position,
    visibility: status?.privacyStatus,
  };
}

export const youtubeListPlaylists: CustomToolEntry = {
  key: 'youtube_list_playlists',
  group: 'Playlists',
  scopes: [YT_SCOPE],
  label: 'YouTube List Playlists',
  description:
    'List the playlists of your YouTube channel. To read further, call again with nextPageToken as pageToken.',
  inputSchema: z.object(paging(50)),
  execute: async (credential, input) => {
    const page = await ytRequest<{ items?: Playlist[]; nextPageToken?: string }>(
      await accessToken(credential),
      'GET',
      'playlists',
      { part: 'snippet,status,contentDetails', mine: true, ...pageOf(input) },
    );
    return {
      playlists: (page.items ?? []).map(playlistSummary),
      nextPageToken: page.nextPageToken ?? null,
    };
  },
};

export const youtubeListPlaylistVideos: CustomToolEntry = {
  key: 'youtube_list_playlist_videos',
  group: 'Playlists',
  scopes: [YT_SCOPE],
  label: 'YouTube List Playlist Videos',
  description:
    'List the videos of a YouTube playlist in their order. itemId is what youtube_remove_from_playlist takes. To read further, call again with nextPageToken as pageToken.',
  inputSchema: z.object({ playlistId, ...paging(50) }),
  execute: async (credential, input) => {
    const page = await ytRequest<{ items?: PlaylistItem[]; nextPageToken?: string }>(
      await accessToken(credential),
      'GET',
      'playlistItems',
      { part: 'snippet,status', playlistId: input.playlistId, ...pageOf(input) },
    );
    return {
      videos: (page.items ?? []).map(itemSummary),
      nextPageToken: page.nextPageToken ?? null,
    };
  },
};

export const youtubeCreatePlaylist: CustomToolEntry = {
  key: 'youtube_create_playlist',
  // It can make the playlist public.
  effect: 'send',
  group: 'Playlists',
  scopes: [YT_SCOPE],
  label: 'YouTube Create Playlist',
  description:
    'Create a playlist on your YouTube channel. It is private unless you set visibility. Returns its id and URL.',
  inputSchema: z.object({
    title: playlistFields.title,
    description: playlistFields.description.optional(),
    visibility: visibility.default('private'),
  }),
  execute: async (credential, input) =>
    playlistSummary(
      await ytRequest<Playlist>(
        await accessToken(credential),
        'POST',
        'playlists',
        { part: 'snippet,status' },
        {
          snippet: { title: input.title, description: input.description },
          status: { privacyStatus: input.visibility ?? 'private' },
        },
      ),
    ),
};

export const youtubeUpdatePlaylist: CustomToolEntry = {
  key: 'youtube_update_playlist',
  // It can make the playlist public.
  effect: 'send',
  group: 'Playlists',
  scopes: [YT_SCOPE],
  label: 'YouTube Update Playlist',
  description:
    'Change the title, description or visibility of one of your YouTube playlists. Fields you leave out keep their value.',
  inputSchema: z.object({
    playlistId,
    title: playlistFields.title.optional(),
    description: playlistFields.description.optional(),
    visibility: visibility.optional(),
  }),
  execute: async (credential, input) => {
    const { title, description, visibility: privacyStatus } = input;
    if ([title, description, privacyStatus].every((field) => field === undefined)) {
      throw new Error('Nothing to change was given.');
    }
    const token = await accessToken(credential);
    const id = String(input.playlistId);
    const { items } = await ytRequest<{ items?: Playlist[] }>(token, 'GET', 'playlists', {
      part: 'snippet,localizations',
      id,
    });
    const current = items?.[0];
    if (!current) throw new Error(`YouTube has no playlist ${id}, or this channel cannot see it.`);
    // An update clears the description, the language and the translations it leaves out. The
    // translations can hold the main text once more, under its own language.
    const { snippet, localizations } = current;
    const defaultLanguage = snippet?.defaultLanguage;
    const text = {
      title: title ?? snippet?.title,
      description: description ?? snippet?.description,
    };
    if (defaultLanguage && localizations?.[defaultLanguage]) localizations[defaultLanguage] = text;
    return playlistSummary(
      await ytRequest<Playlist>(
        token,
        'PUT',
        'playlists',
        { part: ['snippet', 'status', ...(localizations ? ['localizations'] : [])].join(',') },
        {
          id,
          snippet: { ...text, defaultLanguage },
          status: { privacyStatus },
          localizations,
        },
      ),
    );
  },
};

export const youtubeAddToPlaylist: CustomToolEntry = {
  key: 'youtube_add_to_playlist',
  effect: 'write',
  group: 'Playlists',
  scopes: [YT_SCOPE],
  label: 'YouTube Add To Playlist',
  description: 'Add a video to one of your YouTube playlists.',
  inputSchema: z.object({
    playlistId,
    videoId,
    position: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(
        'Place in the playlist, 0 is the first. Only for a playlist sorted manually. Leave it out to let YouTube place the video.',
      ),
  }),
  execute: async (credential, input) =>
    itemSummary(
      await ytRequest<PlaylistItem>(
        await accessToken(credential),
        'POST',
        'playlistItems',
        { part: 'snippet' },
        {
          snippet: {
            playlistId: input.playlistId,
            resourceId: { kind: 'youtube#video', videoId: input.videoId },
            position: input.position,
          },
        },
      ),
    ),
};

export const youtubeRemoveFromPlaylist: CustomToolEntry = {
  key: 'youtube_remove_from_playlist',
  effect: 'write',
  group: 'Playlists',
  scopes: [YT_SCOPE],
  label: 'YouTube Remove From Playlist',
  description: 'Take a video out of one of your YouTube playlists. The video itself stays.',
  inputSchema: z.object({
    itemId: z.string().min(1).describe('itemId from youtube_list_playlist_videos, not a video id.'),
  }),
  execute: async (credential, input) => {
    const id = String(input.itemId);
    await ytRequest(await accessToken(credential), 'DELETE', 'playlistItems', { id });
    return { itemId: id, removed: true };
  },
};
