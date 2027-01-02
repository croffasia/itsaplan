import { z } from 'zod';
import type { CustomToolEntry, ToolFile } from '../../types';
import { accessToken, readAnswer, YT_HOST, YT_SCOPE, ytFetch, ytRequest } from './client';
import { openFile, refuseFile } from './media';
import { languageTag, videoId } from './video';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const FILE_TIMEOUT_MS = 60_000;

interface Caption {
  id: string;
  snippet?: {
    language?: string;
    name?: string;
    trackKind?: string;
    isDraft?: boolean;
    status?: string;
    failureReason?: string;
    lastUpdated?: string;
  };
}

function captionSummary({ id, snippet }: Caption) {
  return {
    id,
    language: snippet?.language,
    name: snippet?.name,
    isAutomatic: snippet?.trackKind?.toLowerCase() === 'asr',
    isDraft: snippet?.isDraft,
    status: snippet?.status,
    failureReason: snippet?.failureReason,
    lastUpdated: snippet?.lastUpdated,
  };
}

async function listCaptions(token: string, id: string): Promise<Caption[]> {
  const { items = [] } = await ytRequest<{ items?: Caption[] }>(token, 'GET', 'captions', {
    part: 'snippet',
    videoId: id,
  });
  return items;
}

export const youtubeListCaptions: CustomToolEntry = {
  key: 'youtube_list_captions',
  group: 'Captions',
  scopes: [YT_SCOPE],
  label: 'YouTube List Captions',
  description:
    'List the caption tracks of a YouTube video: the language, the name and whether YouTube made the track automatically. Read a track with youtube_get_captions.',
  inputSchema: z.object({ videoId }),
  execute: async (credential, input) => {
    const tracks = await listCaptions(await accessToken(credential), String(input.videoId));
    return { captions: tracks.map(captionSummary) };
  },
};

export const youtubeGetCaptions: CustomToolEntry = {
  key: 'youtube_get_captions',
  group: 'Captions',
  scopes: [YT_SCOPE],
  label: 'YouTube Get Captions',
  description:
    'Read a caption track of one of your YouTube videos as text with times, also translated by YouTube into another language.',
  inputSchema: z.object({
    captionId: z.string().min(1).describe('Id of the track from youtube_list_captions.'),
    format: z.enum(['srt', 'vtt']).default('srt'),
    translateTo: languageTag
      .optional()
      .describe('Language to translate the track into, such as "de".'),
  }),
  returnsFile: true,
  execute: async (credential, input): Promise<ToolFile> => {
    const format = String(input.format ?? 'srt');
    const res = await ytFetch(
      await accessToken(credential),
      'GET',
      `${YT_HOST}/youtube/v3/captions/${encodeURIComponent(String(input.captionId))}`,
      { tfmt: format, tlang: input.translateTo },
    );
    if (!res.ok) await readAnswer(res);
    return {
      filename: `captions.${format}`,
      contentType: 'text/plain',
      data: Buffer.from(await res.arrayBuffer()),
    };
  },
};

async function readFile(url: string): Promise<Blob> {
  const file = await openFile(url, 0, AbortSignal.timeout(FILE_TIMEOUT_MS));
  if (file.contentType === 'text/html') {
    return refuseFile(file, `${url} is a web page, not a caption file.`);
  }
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for await (const chunk of file.body) {
    size += chunk.length;
    if (size > MAX_FILE_BYTES) throw new Error(`${url} is larger than 20 MB.`);
    chunks.push(chunk);
  }
  return new Blob(chunks);
}

async function sendCaptions(token: string, track: object, file: Blob, isNew: boolean) {
  const boundary = `captions-${crypto.randomUUID()}`;
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(track)}\r\n`,
    `--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`,
    file,
    `\r\n--${boundary}--`,
  ]);
  const url = new URL(`${YT_HOST}/upload/youtube/v3/captions`);
  url.search = new URLSearchParams({
    uploadType: 'multipart',
    part: isNew ? 'snippet' : 'id',
  }).toString();
  const res = await fetch(url, {
    method: isNew ? 'POST' : 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  return readAnswer<Caption>(res);
}

export const youtubeUploadCaptions: CustomToolEntry = {
  key: 'youtube_upload_captions',
  effect: 'write',
  group: 'Captions',
  scopes: [YT_SCOPE],
  label: 'YouTube Upload Captions',
  description:
    'Add captions to one of your YouTube videos, as text or as a file. They need times, as SRT and VTT have.',
  inputSchema: z.object({
    videoId,
    language: languageTag.describe('Language of the captions, such as "en" or "pt-BR".'),
    name: z
      .string()
      .refine((name) => Buffer.byteLength(name) <= 150, 'The name is longer than 150 bytes.')
      .default('')
      .describe('Name of the track that viewers see. Leave it out for the main track.'),
    text: z.string().min(1).optional().describe('The captions in SRT or VTT format.'),
    fileUrl: z
      .string()
      .url()
      .optional()
      .describe(
        'Instead of text: URL of the caption file, a public one or that of a file attached to a work item.',
      ),
    replace: z
      .boolean()
      .default(false)
      .describe(
        'Replace the track of this language and name if the video has one. Without it the upload fails then.',
      ),
  }),
  execute: async (credential, input) => {
    const { language, text, fileUrl, replace } = input;
    const name = String(input.name ?? '');
    const id = String(input.videoId);
    if ((text === undefined) === (fileUrl === undefined)) {
      throw new Error('Give the captions as text or as fileUrl, one of the two.');
    }
    const file = fileUrl ? await readFile(String(fileUrl)) : new Blob([String(text)]);
    const token = await accessToken(credential);
    const tracks = replace ? await listCaptions(token, id) : [];
    const old = tracks
      .map(captionSummary)
      .find(
        (track) =>
          !track.isAutomatic &&
          track.language?.toLowerCase() === String(language).toLowerCase() &&
          (track.name ?? '') === name,
      );
    if (old) {
      await sendCaptions(token, { id: old.id }, file, false);
      return { id: old.id, language: old.language, name, isDraft: old.isDraft, replaced: true };
    }
    const track = { snippet: { videoId: id, language, name } };
    return { ...captionSummary(await sendCaptions(token, track, file, true)), replaced: false };
  },
};
