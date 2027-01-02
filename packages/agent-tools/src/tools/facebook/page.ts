import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { fbRequest } from './client';

interface PageNode {
  id: string;
  name?: string;
  username?: string;
  category?: string;
  about?: string;
  website?: string;
  link?: string;
  followers_count?: number;
  is_published?: boolean;
}

export const facebookGetPage: CustomToolEntry = {
  key: 'facebook_get_page',
  scopes: ['pages_read_engagement'],
  label: 'Facebook Get Page',
  description:
    'Get your Facebook Page: its name, category, description, website, URL and number of followers.',
  inputSchema: z.object({}),
  execute: async (credential) => {
    const page = await fbRequest<PageNode>(credential, 'GET', 'me', {
      fields: 'id,name,username,category,about,website,link,followers_count,is_published',
    });
    return {
      id: page.id,
      name: page.name,
      username: page.username,
      category: page.category,
      about: page.about,
      website: page.website,
      url: page.link,
      followers: page.followers_count,
      isPublished: page.is_published,
    };
  },
};
