import type { IntegrationListing } from '../../types';
import { githubIcon } from '../github/icon';
import { instagramIcon } from '../instagram/icon';
import { telegramIcon } from '../telegram/icon';
import { threadsIcon } from '../threads/icon';
import { xIcon } from '../x/icon';
import {
  blueskyIcon,
  facebookIcon,
  googleIcon,
  kickIcon,
  pinterestIcon,
  redditIcon,
  rumbleIcon,
  scrapecreatorsIcon,
  snapchatIcon,
  tiktokIcon,
  twitchIcon,
  youtubeIcon,
} from './icons';
import { scrapecreatorsTools } from './tools';

// ScrapeCreators runs in another edition of the app. The core lists it locked, and that edition
// builds the integration on this listing (lockedListing), so the names and descriptions are kept
// here alone. A tool calls one endpoint, and the platforms are groups listed apart, all on one
// API key.
export const scrapecreators: IntegrationListing = {
  key: 'scrapecreators',
  label: 'ScrapeCreators',
  icon: scrapecreatorsIcon,
  description:
    'Reads public profiles, posts, comments, transcripts, search results and ads from TikTok, Instagram, YouTube and more than 20 other platforms.',
  website: 'https://scrapecreators.com',
  credentialSchema: [
    {
      key: 'apiKey',
      label: 'API key',
      type: 'secret',
      required: true,
      help: 'Copy your key from the [ScrapeCreators dashboard](https://app.scrapecreators.com). Each request is paid from your ScrapeCreators credits, one credit for most of them; a new account gets 100 for free.',
    },
  ],
  groups: [
    {
      name: 'TikTok',
      icon: tiktokIcon,
      description:
        "Profiles, a creator's videos, followers and audience, a video with its transcript and comments, live streams, songs, the trending feed and search.",
    },
    {
      name: 'TikTok Shop',
      icon: tiktokIcon,
      description:
        "Product search, a shop's products, a product with its reviews, a creator's showcase.",
    },
    {
      name: 'Instagram',
      icon: instagramIcon,
      description:
        'Profiles with their posts, reels and highlights, a post with its transcript and comments, and search.',
    },
    {
      name: 'YouTube',
      icon: youtubeIcon,
      description:
        'Channels with their videos, shorts, playlists and posts, a video with its transcript, sponsors and comments, and search.',
    },
    {
      name: 'Facebook',
      icon: facebookIcon,
      description:
        'Pages and profiles with their posts, reels, photos and events, a post with its transcript and comments, groups, and search.',
    },
    {
      name: 'Facebook Marketplace',
      icon: facebookIcon,
      description: 'Listings near a place by price, condition and date, and a listing.',
    },
    {
      name: 'X',
      icon: xIcon,
      description:
        "Profiles and a user's posts, a post with its video transcript, communities, and search.",
    },
    {
      name: 'LinkedIn',
      description:
        "A person's profile, company pages and their posts, a post with its transcript, jobs, and search.",
    },
    {
      name: 'Reddit',
      icon: redditIcon,
      description:
        'Subreddits and their posts, a post with its comments and transcript, and search.',
    },
    {
      name: 'Threads',
      icon: threadsIcon,
      description: "Profiles, a user's posts and a post, and search.",
    },
    { name: 'Bluesky', icon: blueskyIcon, description: "Profiles, a user's posts and a post." },
    { name: 'Truth Social', description: "Profiles, a user's posts and a post." },
    {
      name: 'Pinterest',
      icon: pinterestIcon,
      description: "Pins, boards, a user's boards, topics and search.",
    },
    {
      name: 'Snapchat',
      icon: snapchatIcon,
      description:
        'Profiles with their stories and highlights, and Spotlight videos with comments.',
    },
    {
      name: 'Telegram',
      icon: telegramIcon,
      description: 'Public channels, their posts and a post.',
    },
    { name: 'Kwai', description: "Profiles, a user's posts and a post." },
    {
      name: 'Cosmos',
      description: "Profiles, a user's posts and collections, a collection's posts, and search.",
    },
    {
      name: 'Twitch',
      icon: twitchIcon,
      description: "Profiles, a streamer's videos and schedule, and clips with their transcripts.",
    },
    { name: 'Kick', icon: kickIcon, description: 'Clips and their transcripts.' },
    {
      name: 'Rumble',
      icon: rumbleIcon,
      description: "A channel's videos, a video with its transcript and comments, and search.",
    },
    {
      name: 'Ad libraries',
      description:
        "The ad libraries of Meta, TikTok, Google and LinkedIn: ads by keyword, a company's ads, advertisers, and an ad with its transcript.",
    },
    {
      name: 'Creator lookup',
      description:
        "A creator's profiles on other platforms, the emails they show publicly, and the age and gender a profile photo suggests.",
    },
    {
      name: 'Link in bio',
      description: 'Linktree, Komi, Pillar, Linkbio and Linkme pages, and Amazon shops.',
    },
    { name: 'Google Search', icon: googleIcon, description: 'Google results by country and date.' },
    {
      name: 'Music',
      description:
        'Artists, albums, tracks and playlists on Spotify, Apple Music and SoundCloud, and Spotify podcasts.',
    },
    {
      name: 'GitHub',
      icon: githubIcon,
      description:
        "A user's repositories, pull requests, activity and contributions, a repository, and what is trending.",
    },
  ],
  tools: scrapecreatorsTools,
};
