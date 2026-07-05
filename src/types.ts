export interface YouTubeVideo {
  id: string;
  title: string;
  channelTitle: string;
  channelId?: string;
  thumbnailUrl: string;
  viewCount: number;
  likeCount?: number;
  commentCount?: number;
  publishedAt: string;
  duration?: string; // YouTube duration format, e.g., PT3M15s
  categoryId: string;
  tags?: string[];
  description: string;
  regionCode?: string; // 주소 국가 매칭 (KR, US, JP)
}

export interface CategoryFilter {
  id: string;
  label: string;
  description?: string;
}

export interface ApiConfig {
  key: string;
  isMock: boolean;
}

export const YOUTUBE_CATEGORY_IDS = {
  ALL: "0",
  FILM: "1",
  MUSIC: "10",
  SPORTS: "17",
  GAMING: "20",
  PEOPLE: "22",
  ENTERTAINMENT: "24",
  NEWS: "25",
  HOWTO: "26",
  TECH: "28",
  CULTURE_LIFE: "CULTURE_LIFE"
} as const;
