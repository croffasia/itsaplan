import type { ToolDescriptor } from '../../types';

// Written from the ScrapeCreators OpenAPI document: a tool per endpoint, in the group of its
// platform. Do not edit: write it again from the document.
export const scrapecreatorsTools: ToolDescriptor[] = [
  {
    key: 'scrapecreators_tiktok_profile',
    label: 'TikTok Profile',
    description:
      "Fetches public profile data for a TikTok user by their handle or user_id — useful for looking up a creator's identity, bio, and account stats.",
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_profile_region',
    label: 'TikTok Profile Region',
    description:
      'Returns the TikTok region code for a public profile, like `US` for United States or `MX` for Mexico.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_user_audience',
    label: "TikTok User's Audience Demographics",
    description:
      'Retrieves audience demographic data for a TikTok user, showing where their followers are located by country. Costs 26 credits.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_collection_videos',
    label: 'TikTok Collection Videos',
    description:
      'Fetches the videos saved in a public TikTok collection, which TikTok also calls a playlist.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_profile_videos',
    label: 'TikTok Profile Videos',
    description:
      "Fetches videos posted by a TikTok user, sortable by latest or most popular — use this to get a creator's video feed or TikToks.",
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_video',
    label: 'TikTok Video Info',
    description: 'Fetches detailed data for a single TikTok video by URL.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_video_transcript',
    label: 'TikTok Transcript',
    description:
      'Extracts existing transcripts, captions, or subtitles from a TikTok video by URL.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_user_live',
    label: 'TikTok Live',
    description: "Checks a TikTok user's live status and retrieves available live room details.",
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_live',
    label: 'TikTok Live Info',
    description:
      "Gets curated room-level info for a TikTok live from TikTok's public live-room source.",
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_video_comments',
    label: 'TikTok Comments',
    description:
      'Fetches comments on a TikTok video by URL — useful for reading audience reactions, replies, and engagement.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_video_comment_replies',
    label: 'TikTok Comment Replies',
    description: 'Fetches replies to a specific TikTok comment by its ID.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_user_following',
    label: 'TikTok Following',
    description:
      'Retrieves the following list — accounts that a TikTok user follows — by their handle.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_user_followers',
    label: 'TikTok Followers',
    description:
      'Retrieves the follower list of a TikTok account by handle or user_id — useful for seeing who follows a creator or getting subscriber data.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_search_users',
    label: 'TikTok Search Users',
    description:
      'Searches for TikTok users by keyword or name — useful for finding creators or accounts matching a query.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_search_suggestions',
    label: 'TikTok Search Suggestions',
    description:
      'Gets the autocomplete suggestions TikTok shows while someone is typing in search.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_search_hashtag',
    label: 'TikTok Search by Hashtag',
    description:
      'Searches for TikTok videos under a specific hashtag — useful for finding content by topic or trend.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_search_keyword',
    label: 'TikTok Search by Keyword',
    description:
      'Searches for TikTok videos by keyword or phrase — the general video search across all of TikTok.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_search_top',
    label: 'TikTok Top Search',
    description:
      "Searches TikTok's 'Top' results by query — returns both videos and photo carousels, unlike keyword search which only returns videos.",
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_song',
    label: 'TikTok Get Song Details',
    description: 'Fetches detailed metadata for a specific TikTok sound or song by its clipId.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_song_videos',
    label: 'TikToks using Song',
    description:
      'Fetches TikTok videos that use a specific sound or song, identified by its clipId.',
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_get_trending_feed',
    label: 'TikTok Trending Feed',
    description:
      "Fetches TikTok's trending/For You feed for a given region — useful for discovering viral content and what's currently popular.",
    group: 'TikTok',
  },
  {
    key: 'scrapecreators_tiktok_shop_search',
    label: 'TikTok Shop Search',
    description: 'Searches TikTok Shop for products matching a keyword query.',
    group: 'TikTok Shop',
  },
  {
    key: 'scrapecreators_tiktok_shop_products',
    label: 'TikTok Shop Products',
    description: 'Lists all products from a specific TikTok Shop store by its URL.',
    group: 'TikTok Shop',
  },
  {
    key: 'scrapecreators_tiktok_product',
    label: 'TikTok Product Details',
    description: 'Fetches full details for a specific US TikTok Shop product by its URL.',
    group: 'TikTok Shop',
  },
  {
    key: 'scrapecreators_tiktok_shop_product_reviews',
    label: 'TikTok Product Reviews',
    description: 'Fetches customer reviews for a TikTok Shop product by URL or product_id.',
    group: 'TikTok Shop',
  },
  {
    key: 'scrapecreators_tiktok_user_showcase',
    label: 'TikTok User Showcase',
    description:
      "Fetches products featured in a TikTok user's public showcase — the products a creator promotes on their profile.",
    group: 'TikTok Shop',
  },
  {
    key: 'scrapecreators_instagram_profile',
    label: 'Instagram Profile',
    description:
      'After recent Instagram changes, fetching creator metadata and posts requires several requests to Instagram, so this endpoint can be slower.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_basic_profile',
    label: 'Instagram Basic Profile',
    description: 'Fetches a lightweight Instagram profile summary by user ID.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_user_posts',
    label: 'Instagram Posts',
    description: "Returns a paginated feed of a user's public Instagram posts.",
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_user_tagged_posts',
    label: 'Instagram User Tagged Posts',
    description: "Returns up to 10 public posts per page from an Instagram user's Tagged tab.",
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_user_reels',
    label: 'Instagram Reels',
    description: "Returns a paginated list of a user's public Instagram reels (short-form videos).",
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_post',
    label: 'Instagram Post/Reel Info',
    description:
      'Fetches detailed metadata for a single Instagram post or reel by shortcode or URL.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_media_transcript',
    label: 'Instagram Transcript',
    description: 'Generates AI speech-to-text for an Instagram video post or reel.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_search',
    label: 'Instagram Search',
    description: "This route first tries Instagram's anonymous native search.",
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_search_popular',
    label: 'Instagram Popular Search',
    description: 'Use this to explore an Instagram topic and the posts Instagram curates for it.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_search_hashtag',
    label: 'Instagram Search Hashtag Posts',
    description:
      'Use this when you know the exact hashtag and want Google-indexed public Instagram posts or reels, optional date filters, and pagination.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_search_profiles',
    label: 'Instagram Search Profiles',
    description: 'Use this for Instagram-native profile lookup.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_reels_search',
    label: 'Instagram Search Reels',
    description:
      'Use this when you only want Google-indexed Instagram reels matching a keyword or phrase, with optional date filters and pagination.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_audio_reels',
    label: 'Instagram Get Reels By Audio Id',
    description: 'com/reels/audio/{audio_id}/.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_reels_trending',
    label: 'Instagram Trending Reels',
    description:
      "Discovers reels through Instagram's public Popular pages and current featured topics, with pagination handled internally.",
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_post_comments',
    label: 'Instagram Comments',
    description: 'Retrieves comments on a public Instagram post or reel.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_post_comment_replies',
    label: 'Instagram Comment Replies',
    description: 'Retrieves the public replies to a specific Instagram comment.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_user_highlights',
    label: 'Instagram Story Highlights',
    description: 'Returns up to 10 story highlight albums visible on Instagram without signing in.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_user_highlight_detail',
    label: 'Instagram Highlights Details',
    description:
      "Returns a highlight's title, cover URL, user info and available stories from Instagram's public web source.",
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_instagram_profile_post_count',
    label: 'Instagram Profile Post Count',
    description: 'Returns the post count shown on a public Instagram profile.',
    group: 'Instagram',
  },
  {
    key: 'scrapecreators_youtube_channel',
    label: 'YouTube Channel Details',
    description: 'Retrieves comprehensive YouTube channel profile data.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_channel_videos',
    label: 'YouTube Channel Videos',
    description: 'Fetches a paginated list of videos uploaded by a YouTube channel.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_channel_search',
    label: 'YouTube Channel Search',
    description:
      "Search within one YouTube channel using YouTube's native channel search, not global search or local filtering of the channel's latest videos.",
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_channel_playlists',
    label: 'YouTube Channel Playlists',
    description: "Fetches playlists from a YouTube channel's Playlists tab.",
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_channel_lives',
    label: 'YouTube Channel Lives',
    description: "Fetches live streams and past streams from a YouTube channel's Live tab.",
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_channel_community_posts',
    label: 'YouTube Channel Community Posts',
    description: "Fetches community posts from a YouTube channel's Posts tab.",
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_channel_shorts',
    label: 'YouTube Channel Shorts',
    description: 'Retrieves a paginated list of short-form videos (Shorts) from a YouTube channel.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_video',
    label: 'YouTube Video/Short Details',
    description: 'Fetches full details for a YouTube video or short.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_video_transcript',
    label: 'YouTube Transcript',
    description:
      'Retrieves publicly available captions, subtitles, or transcripts from a YouTube video or Short.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_video_sponsors',
    label: 'YouTube Video Sponsors',
    description: 'Experimental endpoint.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_search',
    label: 'YouTube Search',
    description:
      'Searches YouTube by keyword query and returns matching videos, channels, playlists, shorts, shelves, and live streams.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_search_typeahead',
    label: 'YouTube Search Typeahead',
    description: 'Returns the live search suggestions YouTube displays while a user types.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_search_hashtag',
    label: 'YouTube Search by Hashtag',
    description:
      'Searches YouTube for content matching a specific hashtag and returns matching videos with title, URL, thumbnail, view count (views), publish date, duration, and channel info.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_video_comments',
    label: 'YouTube Comments',
    description: 'Fetches comments and replies from a YouTube video.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_video_comment_replies',
    label: 'YouTube Comment Replies',
    description: 'Fetches replies to a specific comment on a YouTube video.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_shorts_trending',
    label: 'YouTube Trending Shorts',
    description:
      'Fetches approximately 48 currently trending YouTube Shorts (viral/popular short-form videos) per call.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_playlist',
    label: 'YouTube Playlist',
    description: 'Retrieves a page of videos in a YouTube playlist.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_youtube_community_post',
    label: 'YouTube Community Post Details',
    description: 'Retrieves the full details of a YouTube community post.',
    group: 'YouTube',
  },
  {
    key: 'scrapecreators_rumble_search',
    label: 'Rumble Search',
    description: 'Searches Rumble videos by keyword.',
    group: 'Rumble',
  },
  {
    key: 'scrapecreators_rumble_channel_videos',
    label: 'Rumble Channel Videos',
    description: 'Gets videos from a Rumble channel by handle or URL.',
    group: 'Rumble',
  },
  {
    key: 'scrapecreators_rumble_video',
    label: 'Rumble Video',
    description: 'Gets Rumble video details by URL.',
    group: 'Rumble',
  },
  {
    key: 'scrapecreators_rumble_video_transcript',
    label: 'Rumble Transcript',
    description: "Gets a Rumble video's transcript when captions are available.",
    group: 'Rumble',
  },
  {
    key: 'scrapecreators_rumble_video_comments',
    label: 'Rumble Comments',
    description: 'Gets all top level comments for a Rumble video by URL.',
    group: 'Rumble',
  },
  {
    key: 'scrapecreators_linkedin_profile',
    label: "LinkedIn Person's Profile",
    description: "Retrieves a person's public LinkedIn profile data.",
    group: 'LinkedIn',
  },
  {
    key: 'scrapecreators_linkedin_company',
    label: 'LinkedIn Company Page',
    description: 'Fetches a LinkedIn company page with details.',
    group: 'LinkedIn',
  },
  {
    key: 'scrapecreators_linkedin_company_posts',
    label: 'LinkedIn Company Posts',
    description: 'Retrieves paginated posts from a LinkedIn company or school page.',
    group: 'LinkedIn',
  },
  {
    key: 'scrapecreators_linkedin_search_jobs',
    label: 'LinkedIn Search Jobs',
    description: "Searches LinkedIn's native public guest jobs listings without login.",
    group: 'LinkedIn',
  },
  {
    key: 'scrapecreators_linkedin_search_posts',
    label: 'LinkedIn Search Posts',
    description:
      'Finds public LinkedIn posts, feed updates, and Pulse articles by keyword using Google Search, then returns post details such as description, author, media, images, like count, comment count, and publ…',
    group: 'LinkedIn',
  },
  {
    key: 'scrapecreators_linkedin_post',
    label: 'LinkedIn Post',
    description: 'Fetches a single LinkedIn post or article.',
    group: 'LinkedIn',
  },
  {
    key: 'scrapecreators_linkedin_job',
    label: 'LinkedIn Job Details',
    description: "Fetches one job from LinkedIn's public guest listings.",
    group: 'LinkedIn',
  },
  {
    key: 'scrapecreators_linkedin_post_transcript',
    label: 'LinkedIn Post Transcript',
    description:
      'Fetches the transcript from a LinkedIn post video when LinkedIn exposes one publicly.',
    group: 'LinkedIn',
  },
  {
    key: 'scrapecreators_facebook_profile',
    label: 'Facebook Profile',
    description: 'Retrieves public Facebook page details.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_profile_reels',
    label: 'Facebook Profile Reels',
    description: 'Fetches up to 10 reels per request from a public Facebook page.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_search_videos',
    label: 'Facebook Search Videos',
    description:
      "Searches Facebook's native public video search without a logged-in account and returns matching videos and Reels.",
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_profile_photos',
    label: 'Facebook Profile Photos',
    description: 'Fetches photos from a public Facebook page with pagination support.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_profile_posts',
    label: 'Facebook Profile Posts',
    description:
      'Returns publicly visible Facebook profile posts, limited to 3 posts per page due to API limitations.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_profile_events',
    label: 'Facebook Profile Events',
    description: 'Get the events of a public Facebook page.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_post',
    label: 'Facebook Post',
    description: 'Retrieves a single public Facebook post or reel by URL.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_post_transcript',
    label: 'Facebook Transcript',
    description: 'Returns the transcript text for a Facebook video post or reel.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_post_comments',
    label: 'Facebook Comments',
    description: 'Fetches comments from a Facebook post or reel with cursor-based pagination.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_post_comment_replies',
    label: 'Facebook Comment Replies',
    description: 'Get the replies to a comment with cursor-based pagination.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_group',
    label: 'Facebook Group Info',
    description: "Fetches the public information shown on a Facebook group's About page.",
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_group_posts',
    label: 'Facebook Group Posts',
    description:
      'Fetches posts from a public Facebook group, limited to 3 posts per page due to API limitations.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_github_user',
    label: 'GitHub User',
    description: 'Retrieves public GitHub user details.',
    group: 'GitHub',
  },
  {
    key: 'scrapecreators_github_user_repositories',
    label: 'GitHub Repositories',
    description:
      "Retrieves a user's public repositories with repo metadata like description, language, stars, forks, topics, license, visibility, default branch, and timestamps.",
    group: 'GitHub',
  },
  {
    key: 'scrapecreators_github_user_pull_requests',
    label: 'GitHub Pull Requests',
    description:
      "Searches public GitHub pull requests authored by a user using GitHub's public search index.",
    group: 'GitHub',
  },
  {
    key: 'scrapecreators_github_user_activity',
    label: 'GitHub Activity',
    description:
      'Retrieves GitHub profile contribution activity for a user from the public profile activity timeline.',
    group: 'GitHub',
  },
  {
    key: 'scrapecreators_github_user_followers',
    label: 'GitHub Followers',
    description: 'Retrieves public GitHub followers for a user.',
    group: 'GitHub',
  },
  {
    key: 'scrapecreators_github_user_following',
    label: 'GitHub Following',
    description: 'Retrieves public accounts followed by a GitHub user.',
    group: 'GitHub',
  },
  {
    key: 'scrapecreators_github_user_contributions',
    label: 'GitHub Contributions',
    description: 'Retrieves the public GitHub contribution graph for a user and year.',
    group: 'GitHub',
  },
  {
    key: 'scrapecreators_github_repository',
    label: 'GitHub Repository',
    description: 'Retrieves public metadata for one GitHub repository.',
    group: 'GitHub',
  },
  {
    key: 'scrapecreators_github_trending_repositories',
    label: 'GitHub Trending Repositories',
    description: "Scrapes GitHub's public Trending repositories page.",
    group: 'GitHub',
  },
  {
    key: 'scrapecreators_github_trending_developers',
    label: 'GitHub Trending Developers',
    description: "Scrapes GitHub's public Trending developers page.",
    group: 'GitHub',
  },
  {
    key: 'scrapecreators_facebook_marketplace_location_search',
    label: 'Facebook Marketplace Location Search',
    description:
      'Searches Facebook Marketplace locations/cities and returns coordinates you can use with the Marketplace Search endpoint.',
    group: 'Facebook Marketplace',
  },
  {
    key: 'scrapecreators_facebook_marketplace_search',
    label: 'Facebook Marketplace Search',
    description:
      'Search Facebook Marketplace by keyword or browse a supported category without query.',
    group: 'Facebook Marketplace',
  },
  {
    key: 'scrapecreators_facebook_marketplace_item',
    label: 'Facebook Marketplace Item',
    description:
      'Fetches details for a Facebook Marketplace item by item id or Marketplace item URL.',
    group: 'Facebook Marketplace',
  },
  {
    key: 'scrapecreators_facebook_events_search',
    label: 'Facebook Search Events',
    description: 'Search for events by name.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_events',
    label: 'Facebook Events',
    description: 'Get the events of a city.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_event_details',
    label: 'Facebook Event Details',
    description: 'Get a specific event by its URL or id.',
    group: 'Facebook',
  },
  {
    key: 'scrapecreators_facebook_adlibrary_ad',
    label: 'Meta Ad Library Ad Details',
    description: 'Retrieves detailed information about a specific Facebook ad by its ID or URL.',
    group: 'Ad libraries',
  },
  {
    key: 'scrapecreators_facebook_adlibrary_ad_transcript',
    label: 'Meta Ad Library Ad Transcript',
    description: 'Retrieves a transcript for a Facebook Ad Library video ad by ID or URL.',
    group: 'Ad libraries',
  },
  {
    key: 'scrapecreators_facebook_adlibrary_search_ads',
    label: 'Meta Ad Library Search',
    description: 'Searches the Meta Ad Library by keyword and returns matching ads.',
    group: 'Ad libraries',
  },
  {
    key: 'scrapecreators_facebook_adlibrary_company_ads',
    label: 'Meta Ad Library Company Ads',
    description:
      'Fetches all ads currently running for a specific company from the Meta Ad Library.',
    group: 'Ad libraries',
  },
  {
    key: 'scrapecreators_facebook_adlibrary_search_companies',
    label: 'Meta Ad Library Search for Companies',
    description:
      'Searches for companies by name in the Meta Ad Library and returns their page IDs for use with other ad library endpoints.',
    group: 'Ad libraries',
  },
  {
    key: 'scrapecreators_tiktok_ad_library_search',
    label: 'TikTok Ad Library Search',
    description:
      "Searches TikTok's public Ads Library using either query for a general search or advertiser_name for advertiser-specific results.",
    group: 'Ad libraries',
  },
  {
    key: 'scrapecreators_tiktok_ad_library_ad',
    label: 'TikTok Ad Library Ad',
    description: 'Fetches one TikTok ad by ID or URL.',
    group: 'Ad libraries',
  },
  {
    key: 'scrapecreators_google_company_ads',
    label: 'Google Ads Company Ads',
    description: 'Fetches public company ads by domain or advertiser_id.',
    group: 'Ad libraries',
  },
  {
    key: 'scrapecreators_google_ad',
    label: 'Google Ads Ad Details',
    description: 'Retrieves detailed information about a specific Google ad.',
    group: 'Ad libraries',
  },
  {
    key: 'scrapecreators_google_adlibrary_advertisers_search',
    label: 'Google Ads Advertiser Search',
    description: 'Searches the Google Ad Transparency Library for advertisers by name.',
    group: 'Ad libraries',
  },
  {
    key: 'scrapecreators_linkedin_ads_search',
    label: 'LinkedIn Search Ads',
    description:
      'Searches the LinkedIn Ad Library by company name, keyword, or companyId with optional country and date filters.',
    group: 'Ad libraries',
  },
  {
    key: 'scrapecreators_linkedin_ad',
    label: 'LinkedIn Ad Details',
    description: 'Retrieves detailed information about a specific LinkedIn ad by URL.',
    group: 'Ad libraries',
  },
  {
    key: 'scrapecreators_twitter_search_posts',
    label: 'X Search Posts',
    description:
      'Finds public X/Twitter post URLs through Google Search, then returns their details using the same public post scraper as /v1/twitter/tweet.',
    group: 'X',
  },
  {
    key: 'scrapecreators_twitter_profile',
    label: 'X Profile',
    description: "Retrieves a Twitter user's profile by handle.",
    group: 'X',
  },
  {
    key: 'scrapecreators_twitter_user_tweets',
    label: 'X User Tweets',
    description: "Fetches tweets from a Twitter user's profile by handle.",
    group: 'X',
  },
  {
    key: 'scrapecreators_twitter_tweet',
    label: 'X Tweet Details',
    description: 'Retrieves detailed information about a specific tweet by URL.',
    group: 'X',
  },
  {
    key: 'scrapecreators_twitter_tweet_transcript',
    label: 'X Transcript',
    description: 'Extracts an AI transcript from a Twitter video tweet.',
    group: 'X',
  },
  {
    key: 'scrapecreators_twitter_community',
    label: 'X Community',
    description: 'Retrieves details about a Twitter/X Community by URL.',
    group: 'X',
  },
  {
    key: 'scrapecreators_twitter_community_tweets',
    label: 'X Community Tweets',
    description: 'Fetches tweets posted within a Twitter/X Community by URL.',
    group: 'X',
  },
  {
    key: 'scrapecreators_reddit_subreddit_details',
    label: 'Reddit Subreddit Details',
    description: 'Retrieves metadata about a subreddit by name or URL.',
    group: 'Reddit',
  },
  {
    key: 'scrapecreators_reddit_subreddit',
    label: 'Reddit Subreddit Posts',
    description: 'Fetches posts from a subreddit with sorting and filtering options.',
    group: 'Reddit',
  },
  {
    key: 'scrapecreators_reddit_subreddit_search',
    label: 'Reddit Subreddit Search',
    description:
      'Searches within a specific subreddit for posts, comments, and media matching a query.',
    group: 'Reddit',
  },
  {
    key: 'scrapecreators_reddit_post',
    label: 'Reddit Post',
    description: 'Retrieves public Reddit post details by URL without fetching or.',
    group: 'Reddit',
  },
  {
    key: 'scrapecreators_reddit_post_comments',
    label: 'Reddit Post Comments',
    description: 'Retrieves comments and post details from a Reddit post by URL.',
    group: 'Reddit',
  },
  {
    key: 'scrapecreators_reddit_post_transcript',
    label: 'Reddit Post Transcript',
    description: 'it URL when Reddit exposes a VTT caption file.',
    group: 'Reddit',
  },
  {
    key: 'scrapecreators_reddit_search',
    label: 'Reddit Search',
    description: 'Searches across all of Reddit for posts or comments matching a query.',
    group: 'Reddit',
  },
  {
    key: 'scrapecreators_truthsocial_profile',
    label: 'Truth Social Profile',
    description: "Retrieves a Truth Social user's public profile.",
    group: 'Truth Social',
  },
  {
    key: 'scrapecreators_truthsocial_user_posts',
    label: 'Truth Social User Posts',
    description: 'Fetches a paginated list of posts from a Truth Social user.',
    group: 'Truth Social',
  },
  {
    key: 'scrapecreators_truthsocial_post',
    label: 'Truth Social Post',
    description: 'Fetches a single Truth Social post by URL.',
    group: 'Truth Social',
  },
  {
    key: 'scrapecreators_threads_profile',
    label: 'Threads Profile',
    description: "Retrieves a Threads user's public profile.",
    group: 'Threads',
  },
  {
    key: 'scrapecreators_threads_user_posts',
    label: 'Threads Posts',
    description: 'Fetches the most recent posts from a Threads user.',
    group: 'Threads',
  },
  {
    key: 'scrapecreators_threads_post',
    label: 'Threads Post',
    description: 'Fetches a single Threads post by URL.',
    group: 'Threads',
  },
  {
    key: 'scrapecreators_threads_search',
    label: 'Threads Search by Keyword',
    description: 'Searches Threads for posts matching a keyword.',
    group: 'Threads',
  },
  {
    key: 'scrapecreators_threads_search_users',
    label: 'Threads Search Users',
    description: 'Searches for Threads users by username.',
    group: 'Threads',
  },
  {
    key: 'scrapecreators_bluesky_profile',
    label: 'Bluesky Profile',
    description: "Retrieves a Bluesky user's public profile.",
    group: 'Bluesky',
  },
  {
    key: 'scrapecreators_bluesky_user_posts',
    label: 'Bluesky Posts',
    description: 'Fetches a paginated feed of posts from a Bluesky user.',
    group: 'Bluesky',
  },
  {
    key: 'scrapecreators_bluesky_post',
    label: 'Bluesky Post',
    description: 'Fetches a single Bluesky post by URL.',
    group: 'Bluesky',
  },
  {
    key: 'scrapecreators_pinterest_search',
    label: 'Pinterest Search',
    description: 'Searches Pinterest for pins matching a query.',
    group: 'Pinterest',
  },
  {
    key: 'scrapecreators_pinterest_pin',
    label: 'Pinterest Pin',
    description: 'Fetches detailed information about a single Pinterest pin by URL.',
    group: 'Pinterest',
  },
  {
    key: 'scrapecreators_pinterest_user_boards',
    label: 'Pinterest User Boards',
    description: 'Fetches a paginated list of boards for a Pinterest user.',
    group: 'Pinterest',
  },
  {
    key: 'scrapecreators_pinterest_topic',
    label: 'Pinterest Topic',
    description: 'Retrieves a public Pinterest topic by its ideas URL.',
    group: 'Pinterest',
  },
  {
    key: 'scrapecreators_pinterest_board',
    label: 'Pinterest Board',
    description: 'Fetches a paginated list of pins from a Pinterest board by URL.',
    group: 'Pinterest',
  },
  {
    key: 'scrapecreators_google_search',
    label: 'Google Search',
    description:
      'Performs a Google search and returns organic results with url, title, and description for each result.',
    group: 'Google Search',
  },
  {
    key: 'scrapecreators_twitch_profile',
    label: 'Twitch Profile',
    description: "Retrieves a Twitch user's public profile by handle.",
    group: 'Twitch',
  },
  {
    key: 'scrapecreators_twitch_user_videos',
    label: 'Twitch User Videos',
    description: 'Fetches a list of videos (100 max) for a Twitch user.',
    group: 'Twitch',
  },
  {
    key: 'scrapecreators_twitch_user_schedule',
    label: 'Twitch User Schedule',
    description: "Fetches a user's schedule by handle.",
    group: 'Twitch',
  },
  {
    key: 'scrapecreators_twitch_clip_transcript',
    label: 'Twitch Clip Transcript',
    description: 'Gets a transcript from a public Twitch clip.',
    group: 'Twitch',
  },
  {
    key: 'scrapecreators_twitch_clip',
    label: 'Twitch Clip',
    description: 'Fetches detailed data for a Twitch clip by URL.',
    group: 'Twitch',
  },
  {
    key: 'scrapecreators_apple_music_artist',
    label: 'Apple Music Artist',
    description: 'Retrieves public Apple Music artist details.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_apple_music_album',
    label: 'Apple Music Album',
    description: 'Retrieves public Apple Music album details.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_apple_music_track',
    label: 'Apple Music Track',
    description: 'Retrieves public Apple Music song details by id or URL.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_apple_music_search',
    label: 'Apple Music Search',
    description:
      'Searches Apple Music and returns public result sections for artists, albums, songs, playlists, stations, and music videos.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_spotify_artist',
    label: 'Spotify Artist',
    description: 'Retrieves detailed information about a Spotify artist by their handle.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_spotify_track',
    label: 'Spotify Track',
    description: 'Retrieves detailed information about a Spotify track by its id or URL.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_spotify_album',
    label: 'Spotify Album',
    description: 'Retrieves detailed information about a Spotify album by its id or URL.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_spotify_playlist',
    label: 'Spotify Playlist',
    description:
      'Retrieves public Spotify playlist metadata and up to 50 tracks by playlist id or URL.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_spotify_search',
    label: 'Spotify Search',
    description: 'Search Spotify for tracks, artists, albums, episodes, podcasts, and audiobooks.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_spotify_podcast',
    label: 'Spotify Podcast',
    description: 'Retrieves detailed information about a Spotify podcast by its id or URL.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_spotify_podcast_episodes',
    label: 'Spotify Podcast Episodes',
    description: 'Returns episodes for a Spotify podcast.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_soundcloud_artist',
    label: 'SoundCloud Artist',
    description: 'Fetches detailed information about a SoundCloud artist by its handle or URL.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_soundcloud_artist_tracks',
    label: 'SoundCloud Artist Tracks',
    description: 'Fetches tracks/songs for a SoundCloud artist by handle or URL.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_soundcloud_track',
    label: 'SoundCloud Track',
    description: 'Fetches detailed information about a SoundCloud track/song by URL.',
    group: 'Music',
  },
  {
    key: 'scrapecreators_kwai_profile',
    label: 'Kwai Profile',
    description: 'Fetches public Kwai profile data.',
    group: 'Kwai',
  },
  {
    key: 'scrapecreators_kwai_user_posts',
    label: 'Kwai User Posts',
    description: 'Fetches a paginated list of public Kwai posts for a user.',
    group: 'Kwai',
  },
  {
    key: 'scrapecreators_kwai_post',
    label: 'Kwai Post',
    description: 'Fetches public Kwai post details.',
    group: 'Kwai',
  },
  {
    key: 'scrapecreators_kick_clip_transcript',
    label: 'Kick Clip Transcript',
    description: 'Gets a transcript from a public Kick clip.',
    group: 'Kick',
  },
  {
    key: 'scrapecreators_kick_clip',
    label: 'Kick Clip',
    description: 'Fetches detailed data for a Kick clip by URL.',
    group: 'Kick',
  },
  {
    key: 'scrapecreators_snapchat_profile',
    label: 'Snapchat User Profile',
    description:
      "Retrieves a Snapchat user's public profile, available story snaps, curated highlights, and Spotlight content by handle.",
    group: 'Snapchat',
  },
  {
    key: 'scrapecreators_snapchat_spotlight',
    label: 'Snapchat Spotlight by Link',
    description: 'Fetches public data for a Snapchat Spotlight video by URL.',
    group: 'Snapchat',
  },
  {
    key: 'scrapecreators_snapchat_spotlight_comments',
    label: 'Snapchat Spotlight Comments by Link',
    description: "Fetches public comments from Snapchat's Spotlight comments API by URL.",
    group: 'Snapchat',
  },
  {
    key: 'scrapecreators_telegram_channel',
    label: 'Telegram Channel Details',
    description: 'Retrieves public Telegram channel or group metadata.',
    group: 'Telegram',
  },
  {
    key: 'scrapecreators_telegram_channel_posts',
    label: 'Telegram Channel Posts',
    description:
      'Retrieves one public web-preview page of Telegram posts with text, publish date, views, reactions when exposed, forwards, media previews, and link previews.',
    group: 'Telegram',
  },
  {
    key: 'scrapecreators_telegram_post',
    label: 'Telegram Post Details',
    description:
      'Retrieves one public Telegram post with its text, publish date, views, reactions when exposed, forward source, media previews, and link preview.',
    group: 'Telegram',
  },
  {
    key: 'scrapecreators_cosmos_profile',
    label: 'Cosmos Profile',
    description: 'Get a public Cosmos profile with bio, links, and follower counts.',
    group: 'Cosmos',
  },
  {
    key: 'scrapecreators_cosmos_user_posts',
    label: 'Cosmos User Posts',
    description: 'Get the public posts saved to a Cosmos user profile.',
    group: 'Cosmos',
  },
  {
    key: 'scrapecreators_cosmos_user_clusters',
    label: 'Cosmos User Collections',
    description: 'Get the public collections owned by a Cosmos user.',
    group: 'Cosmos',
  },
  {
    key: 'scrapecreators_cosmos_post',
    label: 'Cosmos Post',
    description:
      'Get a public Cosmos post with media URLs, captions, source links, and save count.',
    group: 'Cosmos',
  },
  {
    key: 'scrapecreators_cosmos_cluster',
    label: 'Cosmos Collection',
    description:
      'Get a public Cosmos collection with its owner, description, cover, counts, and public subcollections.',
    group: 'Cosmos',
  },
  {
    key: 'scrapecreators_cosmos_cluster_posts',
    label: 'Cosmos Collection Posts',
    description: 'Get public posts saved to a Cosmos collection.',
    group: 'Cosmos',
  },
  {
    key: 'scrapecreators_cosmos_search',
    label: 'Cosmos Search',
    description: 'Search public Cosmos posts by keyword.',
    group: 'Cosmos',
  },
  {
    key: 'scrapecreators_find_social_profiles',
    label: 'Find Social Profiles',
    description:
      'Accepts a supported platform and creator handle, validates both using platform-specific rules, and constructs the canonical source profile URL internally. Finds the creator on the other platforms. Costs 10 credits.',
    group: 'Creator lookup',
  },
  {
    key: 'scrapecreators_find_creator_emails',
    label: 'Find Creator Emails',
    description:
      'Accepts a supported platform and creator handle, using the same verified social-profile discovery flow as Find Social Profiles. Costs 10 credits when it finds an email, 1 otherwise.',
    group: 'Creator lookup',
  },
  {
    key: 'scrapecreators_detect_age_gender',
    label: 'Get Age and Gender',
    description: "Uses AI to analyze a creator's profile photo and estimate their age and gender.",
    group: 'Creator lookup',
  },
  {
    key: 'scrapecreators_linktree',
    label: 'Linktree page',
    description:
      "Scrapes a Linktree page by URL, extracting the creator's profile and all their links.",
    group: 'Link in bio',
  },
  {
    key: 'scrapecreators_komi',
    label: 'Komi page',
    description:
      "Scrapes a Komi page by URL, extracting the creator's profile, social links, and featured content.",
    group: 'Link in bio',
  },
  {
    key: 'scrapecreators_pillar',
    label: 'Pillar page',
    description:
      "Scrapes a Pillar page by URL, extracting the creator's profile, social links, and products.",
    group: 'Link in bio',
  },
  {
    key: 'scrapecreators_linkbio',
    label: 'Linkbio page',
    description: "bio) page by URL, extracting the creator's profile and all their links.",
    group: 'Link in bio',
  },
  {
    key: 'scrapecreators_amazon_shop',
    label: 'Amazon Shop page',
    description: "Scrapes a creator's Amazon Shop page by URL.",
    group: 'Link in bio',
  },
  {
    key: 'scrapecreators_linkme',
    label: 'Linkme Profile',
    description: 'Retrieves a Linkme profile by URL.',
    group: 'Link in bio',
  },
];
