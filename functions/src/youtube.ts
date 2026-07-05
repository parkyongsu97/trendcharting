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

/**
 * 고유화된 비디오 ID에서 원래 유튜브 ID만 분리 추출합니다.
 */
export function getCleanVideoId(id: string): string {
  if (!id) return "";
  return id.split("__")[0];
}

/**
 * ISO 8601 duration format (e.g., PT3M15S, PT45S, PT1H2M10S)을 초 단위 숫자로 변환합니다.
 */
export function parseISO8601Duration(durationStr: string): number {
  if (!durationStr) return 0;
  const matches = durationStr.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!matches) return 0;
  const hours = parseInt(matches[1] || "0", 10);
  const minutes = parseInt(matches[2] || "0", 10);
  const seconds = parseInt(matches[3] || "0", 10);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * 비디오가 한국에서 업로드된/제작된 동영상인지 고도로 판정합니다.
 */
export function isKoreanVideo(video: YouTubeVideo): boolean {
  if (!video) return false;
  
  const titleLower = video.title ? video.title.toLowerCase() : "";
  const channelLower = video.channelTitle ? video.channelTitle.toLowerCase() : "";
  const descLower = video.description ? video.description.toLowerCase() : "";

  // 1. 일본어 문자(히라가나, 가타카나)가 포함되어 있으면 외국(일본) 영상으로 판단
  const hasJapanese = /[\u3040-\u309F\u30A0-\u30FF]/.test(titleLower) || /[\u3040-\u309F\u30A0-\u30FF]/.test(channelLower);
  if (hasJapanese) return false;

  // 2. 유명 해외 채널/브랜드 리스트인 경우 무조건 외국 영상으로 판단
  const famousForeignChannels = [
    "mrbeast", "apple", "marvel", "warner bros", "sony pictures", "universal pictures",
    "disney", "netflix", "billie eilish", "taylor swift", "sabrina carpenter", "ariana grande",
    "coldplay", "eminem", "drake", "the weeknd", "brunomars", "ign", "gamespot", "nintendo", 
    "playstation", "vevo", "lyrical lemonade", "bbc", "colors studios", "espn", "nba", "nfl", "ufc", 
    "tonight show", "saturday night live"
  ];
  const isFamousForeign = famousForeignChannels.some(ch => {
    if (channelLower.includes("korea") || channelLower.includes("코리아") || channelLower.includes("kr")) {
      return false;
    }
    return channelLower.includes(ch);
  });
  if (isFamousForeign) return false;

  // 3. 한국 채널/방송사 키워드가 명시적으로 있으면 무조건 한국 영상으로 판단
  const famousKoreanKeywords = [
    "sbs", "kbs", "mbc", "jtbc", "tvn", "mnet", "channel a", "tv chosun", "yytv", "ytn", "yonhap",
    "뜬뜬", "ddeun", "십오야", "15ya", "워크맨", "workman", "디글", "dgle", "스브스", "크브스", "엠비씨", "티비엔", "엠넷",
    "딩고", "dingo", "오은영", "백종원", "bptg", "문명특급", "차린건 쥐뿔도 없지만", "차쥐뿔", "피식대학", "psick", "요정재형", 
    "성시경", "경식스", "혜리", "salondrip", "살롱드립", "테오", "teo", "티빙", "tving", "웨이브", "wavve", "쿠팡플레이", "coupang",
    "슈카월드", "잇섭", "itsub", "침착맨", "뻘짓연구소", "underkg", "주연", "빠니보틀", "곽튜브", "원지의 하루", "충tv", "풍자",
    "lck", "faker", "t1", "hybe", "smtown", "jyp", "yg", "원더케이", "1thek"
  ];
  const isFamousKorean = famousKoreanKeywords.some(kw => channelLower.includes(kw) || titleLower.includes(kw));
  if (isFamousKorean) return true;

  // 4. 채널명 또는 비디오 제목에 한글이 포함되어 있으면 한국 영상으로 판단
  const hasHangulInTitleOrChannel = /[가-힣]/.test(video.title) || /[가-힣]/.test(video.channelTitle);
  if (hasHangulInTitleOrChannel) return true;

  // 5. 한글이 없지만, K-pop 등의 한류 키워드가 포함되어 있고 태그나 설명에 한국어 흔적이 있는 경우 한국 영상으로 인정
  const kpopKeywords = [
    "rose", "rosé", "bts", "blackpink", "newjeans", "ive", "aespa", 
    "le sserafim", "twice", "seventeen", "stray kids", "itzy", "nct", 
    "red velvet", "g-idle", "iu", "kdrama", "k-pop", "kpop", "babymonster", 
    "illit", "riize", "zerobaseone", "zb1", "tws", "plave", "day6", "qwer", "bibi",
    "jennie", "lisa", "jisoo", "wonyoung", "karina", "winter"
  ];
  const isKpopSubject = kpopKeywords.some(keyword => 
    titleLower.includes(keyword) || 
    channelLower.includes(keyword) ||
    descLower.includes(keyword)
  );
  
  const hasHangulInTags = video.tags && video.tags.some(tag => /[가-힣]/.test(tag));
  const hasHangulInDesc = /[가-힣]/.test(video.description || "");

  if (isKpopSubject && (hasHangulInTags || hasHangulInDesc)) {
    return true;
  }

  return false;
}

/**
 * 비디오가 쇼츠(Shorts) 또는 세로 영상(Vertical video)인지 판단합니다.
 */
export function checkIsShorts(video: YouTubeVideo): boolean {
  if (!video) return false;

  // 1. 영상 길이가 극단적으로 짧은 경우 (60초 이하) 무조건 쇼츠로 필터링
  const durationSec = video.duration ? parseISO8601Duration(video.duration) : 0;
  if (durationSec > 0 && durationSec <= 60) {
    return true;
  }

  // 2. 채널명에 쇼츠나 shorts가 포함되어 있다면 무조건 판정
  const channelLower = video.channelTitle ? video.channelTitle.toLowerCase() : "";
  if (channelLower.includes("shorts") || channelLower.includes("쇼츠")) {
    return true;
  }

  // 3. 제목, 설명, 태그에 명시적인 쇼츠 키워드가 있으면 판정
  const titleLower = video.title ? video.title.toLowerCase() : "";
  const descLower = video.description ? video.description.toLowerCase() : "";

  const explicitShortsKeywords = [
    "shorts",
    "#shorts",
    "short",
    "#short",
    "쇼츠",
    "#쇼츠",
    "숏폼",
    "#숏폼",
    "세로캠",
    "세로영상",
    "세로 직캠",
    "세로직캠",
    "세로라이브",
    "세로 라이브",
    "tiktok",
    "틱톡",
    "reels",
    "릴스",
    "#reels",
    "#릴스"
  ];

  const hasExplicitKeyword = explicitShortsKeywords.some(keyword => 
    titleLower.includes(keyword) || descLower.includes(keyword)
  );
  if (hasExplicitKeyword) return true;

  const hasTag = video.tags && video.tags.some(tag => {
    const tagLower = tag.toLowerCase();
    return tagLower.includes("shorts") || tagLower.includes("쇼츠") || tagLower.includes("short");
  });
  if (hasTag) return true;

  // 4. 새로운 유튜브 쇼츠 규격(최대 180초 / 3분) 대응 필터링:
  if (durationSec > 0 && durationSec <= 180) {
    const famousChannels = [
      "sbs", "kbs", "mbc", "jtbc", "tvn", "mnet", "channel a", "tv chosun", "yytv", "ytn", "yonhap",
      "뜬뜬", "ddeun", "십오야", "15ya", "워크맨", "workman", "디글", "dgle", "스브스", "크브스", "엠비씨", "티비엔", "엠넷",
      "딩고", "dingo", "오은영", "백종원", "bptg", "문명특급", "차린건 쥐뿔도 없지만", "차쥐뿔", "피식대학", "psick", "요정재형", 
      "성시경", "경식스", "혜리", "salondrip", "살롱드립", "테오", "teo", "넷플릭스", "netflix", "디즈니", "disney", 
      "유 퀴즈", "유퀴즈", "꼬꼬무", "공식", "스튜디오", "studio", "티빙", "tving", "웨이브", "wavve", "쿠팡플레이", "coupang"
    ];

    const isFamousChannel = famousChannels.some(kw => channelLower.includes(kw));

    const highQualityKeywords = [
      "mv", "m/v", "music video", "뮤직비디오", "official mv", "official m/v", "official video",
      "performance", "퍼포먼스", "dance practice", "안무연습", "안무 영상", "stage", "live", 
      "first take", "킬링보이스", "killing voice", "직캠", "fancam", "무대", "방송", "가요제",
      "축제", "festival", "concert", "콘서트", "show", "쇼", "trailer", "예고편"
    ];

    const isHighQuality = highQualityKeywords.some(kw => titleLower.includes(kw));

    if (!isFamousChannel && !isHighQuality) {
      return true;
    }
  }

  return false;
}

/**
 * 조회수 숫자를 한국어 가독성에 맞게 포맷팅합니다.
 */
export function formatViews(views: number): string {
  if (isNaN(views) || views < 0) return "조회수 0회";
  
  if (views >= 100000000) {
    const eok = Math.floor(views / 100000000);
    const man = Math.floor((views % 100000000) / 10000);
    return man > 0 ? `조회수 ${eok}억 ${man}만 회` : `조회수 ${eok}억 회`;
  }
  if (views >= 10000) {
    const man = Math.floor(views / 10000);
    return `조회수 ${man}만 회`;
  }
  if (views >= 1000) {
    const cheon = (views / 1000).toFixed(1);
    return `조회수 ${cheon}천 회`;
  }
  return `조회수 ${views}회`;
}

/**
 * 업로드 날짜 경과 시간을 계산합니다.
 */
export function formatTimeAgo(dateString: string): string {
  const publishedDate = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - publishedDate.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHr / 24);
  const diffMonth = Math.floor(diffDay / 30);
  const diffYear = Math.floor(diffMonth / 12);

  if (diffSec < 60) return "방금 전";
  if (diffMin < 60) return `${diffMin}분 전`;
  if (diffHr < 24) return `${diffHr}시간 전`;
  if (diffDay < 30) return `${diffDay}일 전`;
  if (diffMonth < 12) return `${diffMonth}달 전`;
  return `${diffYear}년 전`;
}

/**
 * ISO 8601 Duration을 "03:15" 형태로 포맷팅합니다.
 */
export function formatDuration(duration?: string): string {
  if (!duration) return "";
  
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return "";

  const hours = parseInt(match[1] || "0");
  const minutes = parseInt(match[2] || "0");
  const seconds = parseInt(match[3] || "0");

  const parts = [];
  if (hours > 0) {
    parts.push(hours.toString().padStart(2, "0"));
  }
  parts.push(minutes.toString().padStart(2, "0"));
  parts.push(seconds.toString().padStart(2, "0"));

  return parts.join(":");
}

function getDateAgo(daysAgo: number, hoursAgo = 0): string {
  const date = new Date("2026-05-31T14:20:33Z");
  date.setDate(date.getDate() - daysAgo);
  date.setHours(date.getHours() - hoursAgo);
  return date.toISOString();
}

/**
 * 실감나는 핵심 Mock 데이터베이스 (파일 최적화)
 */
export const MOCK_VIDEOS: YouTubeVideo[] = [
  {
    id: "ekr2nIex040",
    title: "ROSÉ & Bruno Mars - APT. (Official Music Video)",
    channelTitle: "ROSÉ",
    channelId: "UC_UaR233nB2_pBEx7uLqM1g",
    thumbnailUrl: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80",
    viewCount: 425000000,
    likeCount: 18500000,
    commentCount: 950000,
    publishedAt: getDateAgo(1, 3),
    duration: "PT3M24S",
    categoryId: "10",
    tags: ["ROSÉ", "Bruno Mars", "APT", "Vampire Holly", "K-pop", "Pop"],
    description: "ROSÉ & Bruno Mars’ new single 'APT.' is out now! Click to watch the official video.",
    regionCode: "KR"
  },
  {
    id: "ArmDp-zijFI",
    title: "NewJeans (뉴진스) 'Super Shy' Official MV",
    channelTitle: "HYBE LABELS",
    channelId: "UC3IZK9nAS8196rN97wK6W8w",
    thumbnailUrl: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&auto=format&fit=crop&q=80",
    viewCount: 184000000,
    likeCount: 5200000,
    commentCount: 280000,
    publishedAt: getDateAgo(3, 5),
    duration: "PT3M20S",
    categoryId: "10",
    tags: ["NewJeans", "뉴진스", "Super Shy", "Get Up", "HYBE", "ADOR"],
    description: "NewJeans (뉴진스) 'Super Shy' Official MV.",
    regionCode: "KR"
  },
  {
    id: "J9_u4aenHms",
    title: "[LCK] '전설의 귀환' T1 Faker 오리아나 전격 캐리 하이라이트 매드무비",
    channelTitle: "LCK 한국 공식 채널",
    channelId: "UC879_yA7S-S1n0Z1w0R9S0w",
    thumbnailUrl: "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=600&auto=format&fit=crop&q=80",
    viewCount: 1240000,
    likeCount: 45000,
    commentCount: 8900,
    publishedAt: getDateAgo(0, 10),
    duration: "PT14M35S",
    categoryId: "20",
    tags: ["LCK", "Faker", "T1", "League of Legends", "롤", "오리아나"],
    description: "페이커 선수의 기적 같은 클러치 플레이!",
    regionCode: "KR"
  },
  {
    id: "ddeun_pinggyego_01",
    title: "[핑계고] 유재석X이동욱X조세호 설맞이 수다 대잔치 (feat. 욱동이 실물 영접)",
    channelTitle: "뜬뜬 DdeunDdeun",
    channelId: "UC_mock_ddeunddeun",
    thumbnailUrl: "https://images.unsplash.com/photo-1516280440614-37939bbacd6a?w=600&auto=format&fit=crop&q=80",
    viewCount: 5800000,
    likeCount: 210000,
    commentCount: 45000,
    publishedAt: getDateAgo(1, 4),
    duration: "PT45M12S",
    categoryId: "24",
    tags: ["핑계고", "유재석", "이동욱", "조세호", "토크쇼", "뜬뜬", "DdeunDdeun"],
    description: "유재석과 국가대표급 수다 베프 이동욱, 조세호가 함께 풀어놓는 설맞이 특급 토크 퍼레이드!",
    regionCode: "KR"
  },
  {
    id: "shotbox_marriage_01",
    title: "[숏박스] 장기연애 - 결혼식 뷔페가서 마주친 전남친 대참사 4K",
    channelTitle: "숏박스 SHOTBOX",
    channelId: "UC_mock_shotbox",
    thumbnailUrl: "https://images.unsplash.com/photo-1496307653759-2a077d403a6a?w=600&auto=format&fit=crop&q=80",
    viewCount: 4200000,
    likeCount: 154000,
    commentCount: 12000,
    publishedAt: getDateAgo(0, 18),
    duration: "PT5M18S",
    categoryId: "24",
    tags: ["숏박스", "장기연애", "결혼식식사", "상황극", "코미디", "하이퍼리얼리즘"],
    description: "결혼식 뷔페 명당을 선점했지만 마주친 사람은 하필 전남친?! 숨막히는 눈치 게임과 하이퍼리얼 코미디.",
    regionCode: "KR"
  },
  {
    id: "fifteen_hybe_01",
    title: "출장 십오야 - 하이브 레이블즈 아티스트 총출동 대환장 체육대회 본판 풀공개",
    channelTitle: "채널 십오야",
    channelId: "UC_mock_15ya",
    thumbnailUrl: "https://images.unsplash.com/photo-1508098682722-e99c43a406b2?w=600&auto=format&fit=crop&q=80",
    viewCount: 9100000,
    likeCount: 450000,
    commentCount: 84000,
    publishedAt: getDateAgo(2, 2),
    duration: "PT58M45S",
    categoryId: "24",
    tags: ["채널십오야", "나영석", "하이브", "세븐틴", "투모로우바이투게더", "르세라핌", "뉴진스", "체육대회"],
    description: "나영석 PD의 특급 배달 서비스! 하이브 사옥 운동장에서 펼쳐진 소속사 대통합 미니 체육대회 한판승부.",
    regionCode: "KR"
  },
  {
    id: "chungtv_seontae_01",
    title: "[충TV] 충주시 홍보맨 김선태 주무관의 대환장 결재판 던지기 소동 (전부 실화)",
    channelTitle: "충TV",
    channelId: "UC_mock_chungtv",
    thumbnailUrl: "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=600&auto=format&fit=crop&q=80",
    viewCount: 2200000,
    likeCount: 86000,
    commentCount: 15000,
    publishedAt: getDateAgo(0, 12),
    duration: "PT3M15S",
    categoryId: "22",
    tags: ["충TV", "충주시", "김선태", "주무관", "홍보맨", "대안행정", "공무원브이로그"],
    description: "충주시 오리지널 선임 홍보맨 김선태 주무관이 드디어 한건 터트렸다! 결재 도장을 받기 위한 그의 피 말리는 머리싸움.",
    regionCode: "KR"
  },
  {
    id: "mudo_whatnow_01",
    title: "[놀면 뭐하니?] レジェンド歌唱力爆発 SG Wanna Be オーディション",
    channelTitle: "놀면 뭐하니?",
    channelId: "UC_mock_whatnow",
    thumbnailUrl: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80",
    viewCount: 3800000,
    likeCount: 120000,
    commentCount: 34000,
    publishedAt: getDateAgo(4, 5),
    duration: "PT18M50S",
    categoryId: "24",
    tags: ["놀면뭐하니", "유재석", "SG워너비", "가창력오디션", "하모니", "추억여행"],
    description: "감동적인 하모니의 컴백 스테이지!",
    regionCode: "KR"
  },
  {
    id: "q_T-y1u-gOw",
    title: "Billie Eilish - CHIHIRO (Official Music Video)",
    channelTitle: "Billie Eilish",
    thumbnailUrl: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&auto=format&fit=crop&q=80",
    viewCount: 95000000,
    likeCount: 4800000,
    commentCount: 220000,
    publishedAt: getDateAgo(2, 6),
    duration: "PT5M03S",
    categoryId: "10",
    tags: ["Billie Eilish", "CHIHIRO", "Hit Me Hard And Soft", "Alternative", "Pop"],
    description: "Official Music Video for 'CHIHIRO' by Billie Eilish.",
    regionCode: "US"
  },
  {
    id: "ZRtdQ81jPUQ",
    title: "YOASOBI「アイドル」(Idol) Official Music Video",
    channelTitle: "Ayase / YOASOBI",
    thumbnailUrl: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80",
    viewCount: 460000000,
    likeCount: 12000000,
    commentCount: 780000,
    publishedAt: getDateAgo(5),
    duration: "PT3M33S",
    categoryId: "10",
    tags: ["YOASOBI", "アイドル", "Idol", "Oshi No Ko", "Anime Theme"],
    description: "YOASOBI Official Music Video for 'Idol'.",
    regionCode: "JP"
  }
];

function getUnsplashHash(index: number, categoryId: string, format: string): string {
  const images: Record<string, string[]> = {
    [YOUTUBE_CATEGORY_IDS.MUSIC]: ["1511671782779-c97d3d27a1d4", "1514525253161-7a46d19cd819", "1470225620780-dba8ba36b745"],
    [YOUTUBE_CATEGORY_IDS.GAMING]: ["1542751371-adc38448a05e", "1607604276583-eef5d076aa5f", "1552820728-8b83bb6b773f"],
    [YOUTUBE_CATEGORY_IDS.FILM]: ["1536440136628-849c177e76a1", "1635805737707-575885ab0820"],
    [YOUTUBE_CATEGORY_IDS.SPORTS]: ["1508098682722-e99c43a406b2", "1546519638-68e109498ffc", "1516684732162-7e9e19a69141"],
    [YOUTUBE_CATEGORY_IDS.ENTERTAINMENT]: ["1516280440614-37939bbacd6a", "1496307653759-2a077d403a6a"],
    [YOUTUBE_CATEGORY_IDS.NEWS]: ["1526470608268-f974ec723147", "1504711434969-e33886168f5c"],
    [YOUTUBE_CATEGORY_IDS.TECH]: ["1498050108023-c5249f4df085", "1519389950473-47ba0277781c"],
    [YOUTUBE_CATEGORY_IDS.PEOPLE]: ["1522202176988-66273c2fd55f", "1484154218962-a197022b5858"],
    [YOUTUBE_CATEGORY_IDS.ALL]: ["1498050108023-c5249f4df085", "1611162617213-7d7a39e9b1d7"]
  };
  const pool = images[categoryId] || images[YOUTUBE_CATEGORY_IDS.ALL];
  return pool[index % pool.length];
}

const REGION_THEMES: Record<string, {
  channels: Record<string, string[]>;
  nouns: Record<string, string[]>;
  adjectives: Record<string, string[]>;
  suffixes: Record<string, string[]>;
}> = {
  KR: {
    channels: {
      [YOUTUBE_CATEGORY_IDS.MUSIC]: ["HYBE LABELS", "SMTOWN", "JYP Entertainment", "이지금 [IU Official]", "M2", "1theK (원더케이)"],
      [YOUTUBE_CATEGORY_IDS.GAMING]: ["LCK 한국 공식 채널", "T1 Faker", "스포티비 게임즈", "김성회의 G식백과", "침착맨"],
      [YOUTUBE_CATEGORY_IDS.FILM]: ["넷플릭스 코리아", "디즈니 플러스 코리아", "CGV", "고몽 GoMong"],
      [YOUTUBE_CATEGORY_IDS.SPORTS]: ["SPOTV 스포츠", "KBS N SPORTS", "JTBC Sports", "슛포러브", "tvN SPORTS"],
      [YOUTUBE_CATEGORY_IDS.ENTERTAINMENT]: ["뜬뜬 DdeunDdeun", "숏박스 SHOTBOX", "놀면 뭐하니?", "채널 십오야", "워크맨 Workman", "유 퀴즈 온 더 블럭", "피식대학 Psick University"],
      [YOUTUBE_CATEGORY_IDS.NEWS]: ["KBS 뉴스", "JTBC News", "SBS 뉴스", "슈카월드", "YTN 뉴스"],
      [YOUTUBE_CATEGORY_IDS.TECH]: ["뻘짓연구소 Bbuilt", "잇섭 ITSub", "UNDERkg", "디에디트 THE EDIT", "주연 ZUYONI"],
      [YOUTUBE_CATEGORY_IDS.PEOPLE]: ["빠니보틀 Pani Bottle", "곽튜브 Kwaktube", "원지의 하루", "충TV (김선태 주무관)", "오킹TV", "풍자테레비"],
      [YOUTUBE_CATEGORY_IDS.ALL]: ["KBS 뉴스", "JTBC News", "SBS 뉴스", "슈카월드"]
    },
    nouns: {
      [YOUTUBE_CATEGORY_IDS.MUSIC]: ["NewJeans 신곡 라이브", "에스파 신곡 안무연습", "아이브 최신 컴백곡", "르세라핌 월드투어", "데이식스 대학축제"],
      [YOUTUBE_CATEGORY_IDS.GAMING]: ["페이커 전설의 5인 오리아나 궁배달", "롤드컵 결승전 마지막 한타", "발로란트 레전드 클러치 스킬", "마인크래프트 야생 생존기"],
      [YOUTUBE_CATEGORY_IDS.FILM]: [
        "기생충 2: 지하의 비밀 독점 예고편",
        "명량 이순신장군 대첩 무삭제 전투 씬",
        "범죄도시5 마동석 논스톱 액션 오프닝 씬"
      ],
      [YOUTUBE_CATEGORY_IDS.SPORTS]: [
        "손흥민 30미터 질주 원더골",
        "황희찬 극적 헤더 골",
        "이강인 PSG 택배 패스 어시스트"
      ],
      [YOUTUBE_CATEGORY_IDS.ENTERTAINMENT]: [
        "[핑계고] 유재석X이동욱X조세호 수다 대잔치",
        "뜬뜬 핑계고 유재석과 찐친들의 끝없는 토크",
        "[숏박스] 장기연애 - 결혼식 뷔페 전남친 대참사",
        "놀면 뭐하니? 유재석X하하X미주 봄맞이 야유회",
        "백종원 시장 골목 숨은 맛집 사장님 솔루션"
      ],
      [YOUTUBE_CATEGORY_IDS.NEWS]: [
        "국내 기준 금리 인상 동향 전망",
        "서울 주택 공급 대책 심층 브리핑",
        "누리호 우주 개발 발사 성공 비화"
      ],
      [YOUTUBE_CATEGORY_IDS.TECH]: [
        "아이폰 18 프로 가감없는 일사용 솔직 후기",
        "갤럭시 Z폴드8 깜짝 유출 디자인과 성능",
        "차세대 그래픽카드 게이밍 벤치마크"
      ],
      [YOUTUBE_CATEGORY_IDS.PEOPLE]: [
        "빠니보틀 브라질 슬럼가 야시장 먹방 로드",
        "곽튜브 우즈베키스탄 현지 결혼식 하객 참석기",
        "충주시 홍보맨 김선태 주무관의 다이어리"
      ],
      [YOUTUBE_CATEGORY_IDS.ALL]: ["아이폰 18 프로 가감없는 실사용 후기", "국내 금리 인상 전망", "서울 숨겨진 가성비 식당"]
    },
    adjectives: {
      [YOUTUBE_CATEGORY_IDS.MUSIC]: ["눈물나는 전율의 역대급 라이브", "중독성 끝판왕 킬링 포인트", "글로벌 팬 극찬 릴레이"],
      [YOUTUBE_CATEGORY_IDS.GAMING]: ["현장 해설진 울다 지친 컨트롤", "심장 쫄깃해지는 역전 캐리", "유튜브 최초 공개 세기말 하드캐리"],
      [YOUTUBE_CATEGORY_IDS.FILM]: [
        "블록버스터급 스케일과 압도적 연출",
        "가슴이 웅장해지는 사운드트랙",
        "관객들이 소름 돋아 대성통곡한 명장면"
      ],
      [YOUTUBE_CATEGORY_IDS.SPORTS]: [
        "다시 봐도 온몸에 전율 돋는 명장면",
        "상대 팀 사기를 완벽히 박살 낸 궤적",
        "해설진도 울컥한 깜짝 인터뷰"
      ],
      [YOUTUBE_CATEGORY_IDS.ENTERTAINMENT]: [
        "배꼽 빠져 오디오 터진 레전드 클립",
        "웃음 가득한 주말 안방 예능 대축제",
        "광대 승천하는 미친 텐션의 티키타카"
      ],
      [YOUTUBE_CATEGORY_IDS.NEWS]: [
        "경제 전문가 10인이 분석한 핵심 쟁점",
        "우리 생활을 근본적으로 바꾸는 세부 사항들",
        "전문기자가 조목조목 짚어주는 팩트체크"
      ],
      [YOUTUBE_CATEGORY_IDS.TECH]: [
        "돈값 제대로 하는 최고의 역대급 꿀템",
        "개발 단계부터 전 세계가 경탄한 기술",
        "기존 한계를 완전히 깨부순 압도적 스펙"
      ],
      [YOUTUBE_CATEGORY_IDS.PEOPLE]: [
        "쉴 새 없이 웃음 터지는 저 세상 텐션",
        "도심을 떠나 가슴 뻥 뚫리는 힐링 라이프",
        "따뜻하고 감동적인 이야기"
      ],
      [YOUTUBE_CATEGORY_IDS.ALL]: ["돈값 제대로 하는 최고의 대박 꿀템", "조용히 엄청난 이득 보고 있는 비결"]
    },
    suffixes: {
      video: ["【풀버전 실황】", "[단독 인터뷰 포함]", "특별 기념 영상"],
      shorts: ["#shorts", "역대급 1분 요약 #shorts"]
    }
  },
  US: {
    channels: {
      "10": ["Lyrical Lemonade", "Vevo Music", "BBCOfficial", "Colors Studios"],
      "20": ["MrBeast Gaming", "IGN", "GameSpot", "Nintendo of America"],
      "1": ["Netflix US", "Warner Bros. Pictures", "Universal Pictures", "Sony Pictures"],
      "17": ["ESPN Highlights", "NBA Official", "NFL Network", "UFC Ultimate"],
      "24": ["The Tonight Show", "MrBeast Clips", "Saturday Night Live"],
      "0": ["TED Talks", "Marques Brownlee", "CaseyNeistat Vlogs"]
    },
    nouns: {
      "10": ["Taylor Swift - Midnight Showcase", "Billie Eilish New Acoustic Piano Session", "Sabrina Carpenter Global Tour"],
      "20": ["GTA 6 Official Gameplay Reveal", "Minecraft 100 Days Hardcore Challenge", "Elden Ring No Hit Speedrun"],
      "1": ["Avengers Secret Wars Teaser Release", "Interstellar 4K Remastered Special", "Joker 2 Behind The Scenes"],
      "17": ["LeBron James Ultimate Buzzer Beater", "Leo Messi Epic Solo Dribble Runs", "Conor McGregor Brutal KO Rematch"],
      "24": ["Gordon Ramsay Screaming At Contestants", "MrBeast Survived 50 Hours In Wasteland", "Jimmy Fallon Extreme Lie Detector"],
      "0": ["iPhone 18 Pro Comprehensive Tech Review", "Exploring An Abandoned $10M Mega Mansion", "Tokyo Street Food Tour"]
    },
    adjectives: {
      "10": ["Incredible Studio Live Performance", "Mind-blowing Vocal High Notes", "Viral Dance Remix Version"],
      "20": ["Incredibly Unbelievable Clutch Play", "Unstoppable Pro Player Tournament Sweep", "God-Tier Hidden Tips For Gamers"],
      "1": ["That Made Everyone Cry Instantly", "Stunning Cinematic Masterpiece", "Why This Director is Pure Genius"],
      "17": ["Unreal Reaction From Fans In Stadium", "Absolute Monster Masterclass Playoff", "Post Match Crazy Locker Room Drama"],
      "24": ["Hilarious Moments That Will Break You", "Insanely Crazy Mega Money Challenge", "Relaxing Beautiful Outdoor Travel Escape"],
      "0": ["That Will Save You Tons of Cash", "That Actually Works Exceptionally Well", "Life Changing Simple Habits"]
    },
    suffixes: {
      video: ["[Official Video]", "[Premium HD]", "[Exclusive Behind The Scenes]"],
      shorts: ["#shorts", "Watch Til the End! #shorts", "#viral #shorts"]
    }
  },
  JP: {
    channels: {
      "10": ["Ayase / YOASOBI", "米津玄師 Kenshi Yonezu", "THE FIRST TAKE Official", "Ado Official Channel"],
      "20": ["任天堂公式チャンネル", "Capcom Game JP", "ポケモン公式YouTube", "スクウェア・エニックス JP"],
      "1": ["ワーナー・ブラザース公式", "東宝MOVIEチャンネル", "ソニー・ピクチャーズ公式"],
      "17": ["NPB公式チャンネル JP", "DAZN Japan Sports", "JFA TV 日本サッカー"],
      "24": ["HIKAKINTV", "はじめしゃちょー", "東海オンエア", "AbemaTV公式"],
      "0": ["ANN News CH", "FNN News JP", "東京グルメ紹介"]
    },
    nouns: {
      "10": ["YOASOBI 待望の海外フェス新曲", "米津玄師 新曲アコースティック生演奏", "Ado 圧倒的な破壊力の生ライブ歌唱"],
      "20": ["ゼルダの伝説 最新アップデート徹底解析", "マリオカート8DX 最強プレイヤーのテクニック", "エルデンリング 完全無傷ボス攻略配信"],
      "1": ["기생충 半地下の家族 モノクローム版 予告編", "シン・ゴジラ 超ド級のVFX製作舞台裏", "デューン 砂의 惑星 パート2 決戦劇場版トレーラー", "タイタニック 3D劇場再上映ビハインド"],
      "17": ["大谷翔平 55号超특대홈런 충격탄", "三笘薫 相手DF를 완벽하게 무너뜨리는 신 드리블", "侍ジャパン WBC奇跡の激闘舞台裏"],
      "24": ["はじめしゃちょー 巨大すぎる穴落とし大ドッキリ", "THE FIRST TAKE 白スタジオ一発撮り", "ヒ카킨 自택에서 100만엔 초고급 식재료를 조리"],
      "0": ["新型 iPhone Pro 최속 혼네 리뷰", "東京의 숨겨진 극상 간장 라면 명소"]
    },
    adjectives: {
      "10": ["鳥肌が立つ神ライブパフォーマンス", "圧倒的な超高音ボイス", "世界中のファンが絶賛した名曲"],
      "20": ["実況陣も驚愕した神コントロール", "心臓バクバク의 1vs5 逆転클래치", "世界記録を更新した伝説의 瞬間"],
      "1": ["圧倒的な映像美와 壮大な演出", "観客이 눈물 흘린 究極의 名시점", "전 미국이 감탄한 충격 피날레"],
      "17": ["何度見ても鳥肌が立つ名場面", "상대 팀 사기를 박살 낸 원더 골", "스타디움 전역이 환호성에 휩싸인 순간"],
      "24": ["お腹가 찢어질 정도로 웃기는 레전드", "아무도 예상 못한 깜짝 몰래카메라", "현장 스태프들 웃느라 촬영 중단 대참사"],
      "0": ["직접 써보고 깨달은 솔직 담백 리뷰", "알아두면 유용한 가성비 꿀템 정보", "평생 후회 없는 극상 명가 탐방기"]
    },
    suffixes: {
      video: ["【公式MV】", "【特別インタビュー】", "【未公開シーン】"],
      shorts: ["#shorts", "1분 해설 #shorts", "#대박 #shorts"]
    }
  }
};

/**
 * ISO 8601 Duration 포맷(PT##M##S 등)을 초 단위 숫자로 완벽 변환합니다.
 */
export function parseDurationToSeconds(duration: string): number {
  if (!duration) return 0;
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] || "0", 10);
  const minutes = parseInt(match[2] || "0", 10);
  const seconds = parseInt(match[3] || "0", 10);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * 실시간 트렌드 영상이 없거나 API Key가 비어있을 시 가짜 영상을 역동적으로 조립하는 모의 생성기
 */
export function generateMockVideos(
  regionCode: string,
  categoryId: string,
  format: "video" | "shorts" = "video"
): YouTubeVideo[] {
  const theme = REGION_THEMES[regionCode] || REGION_THEMES["KR"];
  const targetCategory = categoryId === "0" ? "0" : categoryId;
  const categoriesToUse = targetCategory === "0"
    ? ["10", "20", "1", "17", "24"] // 대표 카테고리들
    : targetCategory === "CULTURE_LIFE"
    ? ["1", "2", "15", "17", "19", "22", "23", "24", "26", "27", "28", "29", "32", "33", "34", "35", "36", "37", "38", "39", "40", "41", "43"]
    : [targetCategory];

  const list: YouTubeVideo[] = [];

  const realMocks = MOCK_VIDEOS.filter((v) => {
    const regionMatch = v.regionCode === regionCode;
    const categoryMatch =
      targetCategory === "0" ||
      v.categoryId === targetCategory ||
      (targetCategory === "CULTURE_LIFE" && ["1", "2", "15", "17", "19", "22", "23", "24", "26", "27", "28", "29", "32", "33", "34", "35", "36", "37", "38", "39", "40", "41", "43"].includes(v.categoryId));
    return regionMatch && categoryMatch;
  });

  for (const v of realMocks) {
    list.push({ ...v });
  }

  let index = 0;
  while (list.length < 2000 && index < 6000) {
    const currentCat = categoriesToUse[index % categoriesToUse.length];
    
    const channels = theme.channels[currentCat] || theme.channels["0"] || ["YouTube Creator"];
    const nouns = theme.nouns[currentCat] || theme.nouns["0"] || ["Trending Topic"];
    const adjectives = theme.adjectives[currentCat] || theme.adjectives["0"] || ["Amazing"];
    const suffixes = theme.suffixes[format] || [""];

    const channel = channels[index % channels.length];
    const noun = nouns[index % nouns.length];
    const adj = adjectives[index % adjectives.length];
    const suffix = suffixes[index % suffixes.length];

    const title = format === "shorts"
      ? `${adj} ${noun} ${suffix}`
      : `[실시간 트렌드] ${adj} ${noun} ${suffix}`;

    const videoId = `mock_${regionCode}_${currentCat}_${format}_${index}`;
    const unsplashHash = getUnsplashHash(index, currentCat, format);
    const thumbUrl = `https://images.unsplash.com/photo-${unsplashHash}?w=600&auto=format&fit=crop&q=80`;

    const viewCount = Math.floor(10000 + (Math.sin(index) + 1) * 1200000);
    const likeCount = Math.floor(viewCount * 0.05);
    const commentCount = Math.floor(viewCount * 0.005);
    const publishedAt = getDateAgo(1 + (index % 5), index % 24);

    const duration = format === "shorts"
      ? `PT0M${15 + (index % 45)}S`
      : `PT${4 + (index % 15)}M${index % 60}S`;

    if (!list.some(item => item.title === title)) {
      list.push({
        id: videoId,
        title,
        channelTitle: channel,
        channelId: `UC_mock_${channel}`,
        thumbnailUrl: thumbUrl,
        viewCount,
        likeCount,
        commentCount,
        publishedAt,
        duration,
        categoryId: currentCat,
        tags: [channel, "실시간인급동", regionCode],
        description: `${channel} 채널의 실시간 대화제 콘텐츠. 영상의 상세 정보를 제공해 드립니다.`,
        regionCode
      });
    }

    index++;
  }

  return list;
}

/**
 * YouTube Data API v3 연계 및 견고한 정합성 보장 렌더링 로직
 */
export async function fetchTrendingVideos(
  apiKey: string | null,
  categoryId: string,
  regionCode = "KR",
  videoFormat: "video" | "shorts" = "video",
  isInternalCall = false
): Promise<YouTubeVideo[]> {
  const resolvedFormat = videoFormat;

  if (categoryId === "0" && !isInternalCall) {
    const targetCategories = ["0", "10", "20", "25", "CULTURE_LIFE"];
    try {
      const results = await Promise.all(
        targetCategories.map(async (cat) => {
          try {
            return await fetchTrendingVideos(apiKey, cat, regionCode, videoFormat, true);
          } catch (err) {
            console.warn(`Failed to fetch individual category ${cat} for All Comprehensive list:`, err);
            return [];
          }
        })
      );
      const mergedVideos: YouTubeVideo[] = [];
      const seenIds = new Set<string>();
      
      const allVideos = results.flat();
      allVideos.sort((a, b) => b.viewCount - a.viewCount);
      
      for (const video of allVideos) {
        if (!seenIds.has(video.id)) {
          seenIds.add(video.id);
          mergedVideos.push(video);
        }
      }
      return mergedVideos.slice(0, 2000);
    } catch (err) {
      console.warn("Failed to fetch concurrent categories for All list:", err);
    }
  }

  if (categoryId === "CULTURE_LIFE") {
    const subCategories = ["1", "2", "15", "17", "19", "22", "23", "24", "26", "27", "28", "29", "32", "33", "34", "35", "36", "37", "38", "39", "40", "41", "43"];
    try {
      const results = await Promise.all(
        subCategories.map(async (subCat) => {
          try {
            return await fetchTrendingVideos(apiKey, subCat, regionCode, videoFormat, true);
          } catch (err) {
            console.warn(`Failed to fetch individual subcategory ${subCat}:`, err);
            return [];
          }
        })
      );
      const mergedVideos: YouTubeVideo[] = [];
      const seenIds = new Set<string>();
      
      const allVideos = results.flat();
      allVideos.sort((a, b) => b.viewCount - a.viewCount);
      
      for (const video of allVideos) {
        if (!seenIds.has(video.id)) {
          seenIds.add(video.id);
          mergedVideos.push(video);
        }
      }
      return mergedVideos.slice(0, 2000);
    } catch (err) {
      console.warn("Failed to fetch concurrent culture/life subcategories:", err);
    }
  }

  if (!apiKey || apiKey.trim() === "") {
    await new Promise((resolve) => setTimeout(resolve, 50));
    const mocks = generateMockVideos(regionCode, categoryId, resolvedFormat);
    const finalMocks = mocks.filter(video => {
      if (categoryId !== "0" && categoryId !== "CULTURE_LIFE" && video.categoryId !== categoryId) return false;
      return true;
    });
    return finalMocks;
  }

  const UNSUPPORTED_CHART_CATEGORIES = ["32", "33", "34", "35", "36", "37", "38", "39", "40", "41", "42", "43", "44"];
  if (UNSUPPORTED_CHART_CATEGORIES.includes(categoryId)) {
    return [];
  }

  const TARGET_COUNT = 2000; 
  const MAX_PAGES = 50;     
  
  let validVideos: YouTubeVideo[] = [];
  let nextPageToken: string | null = null;
  let pagesFetched = 0;

  try {
    const isSpecialCategory = categoryId === "0";
    const categoryQuery = isSpecialCategory ? "" : `&videoCategoryId=${categoryId}`;
    
    while (pagesFetched < MAX_PAGES && validVideos.length < TARGET_COUNT) {
      let url = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails,status&chart=mostPopular&regionCode=${regionCode}&hl=ko&maxResults=50${categoryQuery}&key=${apiKey}`;
      
      if (nextPageToken) {
        url += `&pageToken=${nextPageToken}`;
      }
      
      const response = await fetch(url);
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error?.message || `HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      const items = data.items || [];
      nextPageToken = data.nextPageToken || null;
      pagesFetched++;
      
      const filteredItems = items.filter((item: any) => {
        const status = item.status || {};
        const snippet = item.snippet || {};
        const contentDetails = item.contentDetails || {};
        const statistics = item.statistics || {};
        
        if (categoryId !== "0" && snippet.categoryId !== categoryId) {
          return false;
        }

        if (status.privacyStatus !== "public" || status.embeddable !== true) {
          return false;
        }

        if (status.uploadStatus && status.uploadStatus !== "processed") {
          return false;
        }

        const contentRating = contentDetails.contentRating || {};
        if (contentRating.ytRating === "ytAgeRestricted") {
          return false;
        }

        const restriction = contentDetails.regionRestriction;
        if (restriction) {
          const currentRegion = (regionCode || "KR").toUpperCase();
          if (restriction.blocked && restriction.blocked.some((code: string) => code.toUpperCase() === currentRegion)) {
            return false;
          }
          if (restriction.allowed && !restriction.allowed.some((code: string) => code.toUpperCase() === currentRegion)) {
            return false;
          }
        }

        const title = snippet.title || "";
        const description = snippet.description || "";
        const lowerTitle = title.toLowerCase();
        const lowerDesc = description.toLowerCase();

        const duration = contentDetails.duration || "";
        const durationSec = parseDurationToSeconds(duration);

        if (durationSec > 0 && durationSec <= 30) {
          return false;
        }

        const channelTitle = snippet.channelTitle || "";
        const channelLower = channelTitle.toLowerCase();
        if (channelLower.includes("shorts") || channelLower.includes("쇼츠")) {
          return false;
        }

        const tags = snippet.tags || [];
        const hasShortsTag = tags.some((tag: string) => {
          const t = tag.toLowerCase();
          return t.includes("shorts") || t.includes("쇼츠") || t.includes("short");
        });
        if (hasShortsTag) {
          return false;
        }

        const explicitShortsKeywords = [
          "shorts",
          "#shorts",
          "short",
          "#short",
          "쇼츠",
          "#쇼츠",
          "숏폼",
          "#숏폼",
          "세로캠",
          "세로영상",
          "세로 직캠",
          "세로직캠",
          "세로라이브",
          "세로 라이브",
          "tiktok",
          "틱톡",
          "reels",
          "릴스",
          "#reels",
          "#릴스"
        ];

        const hasExplicitKeyword = explicitShortsKeywords.some(keyword => 
          lowerTitle.includes(keyword) || lowerDesc.includes(keyword)
        );
        if (hasExplicitKeyword) {
          return false;
        }

        if (durationSec > 0 && durationSec <= 180) {
          const famousChannels = [
            "sbs", "kbs", "mbc", "jtbc", "tvn", "mnet", "channel a", "tv chosun", "yytv", "ytn", "yonhap",
            "뜬뜬", "ddeun", "십오야", "15ya", "워크맨", "workman", "디글", "dgle", "스브스", "크브스", "엠비씨", "티비엔", "엠넷",
            "딩고", "dingo", "오은영", "백종원", "bptg", "문명특급", "차린건 쥐뿔도 없지만", "차쥐뿔", "피식대학", "psick", "요정재형", 
            "성시경", "경식스", "혜리", "salondrip", "살롱드립", "테오", "teo", "넷플릭스", "netflix", "디즈니", "disney", 
            "유 퀴즈", "유퀴즈", "꼬꼬무", "공식", "스튜디오", "studio", "티빙", "tving", "웨이브", "wavve", "쿠팡플레이", "coupang"
          ];
          const isFamousChannel = famousChannels.some(kw => channelLower.includes(kw));

          const highQualityKeywords = [
            "mv", "m/v", "music video", "뮤직비디오", "official mv", "official m/v", "official video",
            "performance", "퍼포먼스", "dance practice", "안무연습", "안무 영상", "stage", "live", 
            "first take", "킬링보이스", "killing voice", "직캠", "fancam", "무대", "방송", "가요제",
            "축제", "festival", "concert", "콘서트", "show", "쇼", "trailer", "예고편"
          ];
          const isHighQuality = highQualityKeywords.some(kw => lowerTitle.includes(kw));

          if (!isFamousChannel && !isHighQuality) {
            return false;
          }
        }

        const viewCountNum = parseInt(statistics.viewCount || "0", 10);
        if (viewCountNum < 10000) {
          return false;
        }

        const blacklist = [
          "teaser",
          "티저",
          "삭제된",
          "private",
          "deleted video",
          "private video",
          "비공개 동영상",
          "찾을 수 없는",
          "removed"
        ];
        const hasBlacklist = blacklist.some(term => lowerTitle.includes(term) || lowerDesc.includes(term));
        if (hasBlacklist) {
          return false;
        }

        const hasAlphanumericOrKorean = /[가-힣a-zA-Z0-9]/.test(title);
        if (!hasAlphanumericOrKorean) {
          return false;
        }

        if (snippet.liveBroadcastContent && snippet.liveBroadcastContent !== "none") {
          return false;
        }

        return true;
      });
      
      const mappedVideos: YouTubeVideo[] = filteredItems.map((item: any) => {
        const snippet = item.snippet || {};
        const stats = item.statistics || {};
        const contentDetails = item.contentDetails || {};
        const thumbnails = snippet.thumbnails || {};
        
        const thumbUrl =
          thumbnails.maxres?.url ||
          thumbnails.standard?.url ||
          thumbnails.high?.url ||
          thumbnails.medium?.url ||
          thumbnails.default?.url ||
          "https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?w=600&auto=format&fit=crop&q=80";
  
        let extractedId = "";
        if (item) {
          if (typeof item.id === "string") {
            extractedId = item.id;
          } else if (item.id && typeof item.id === "object") {
            extractedId = item.id.videoId || item.id.playlistId || item.id.id || "";
          }
        }
  
        return {
          id: extractedId || "",
          title: snippet.title || "제목 없음",
          channelTitle: snippet.channelTitle || "채널 정보 없음",
          channelId: snippet.channelId,
          thumbnailUrl: thumbUrl,
          viewCount: parseInt(stats.viewCount || "0", 10),
          likeCount: stats.likeCount ? parseInt(stats.likeCount, 10) : undefined,
          commentCount: stats.commentCount ? parseInt(stats.commentCount, 10) : undefined,
          publishedAt: snippet.publishedAt,
          duration: contentDetails.duration,
          categoryId: snippet.categoryId || "0",
          tags: snippet.tags || [],
          description: snippet.description || "",
          regionCode
        };
      });
  
      const existingIds = new Set(validVideos.map((v) => v.id));
      for (const video of mappedVideos) {
        if (!existingIds.has(video.id)) {
          validVideos.push(video);
        }
      }

      if (!nextPageToken) {
        break;
      }
    }
  
    return validVideos.slice(0, TARGET_COUNT);
  } catch (error: any) {
    const errorMsg = error?.message || String(error);
    const isEntityNotFound = errorMsg.includes("Requested entity was not found") || errorMsg.includes("not found");
    const isUnsupportedChart = errorMsg.includes("video chart is not supported") || errorMsg.includes("not supported") || errorMsg.includes("not available");
    
    if (isEntityNotFound || isUnsupportedChart) {
      console.info(`[YouTube API Info] Category ${categoryId} not found or unsupported for chart in region ${regionCode}. (Reason: ${errorMsg})`);
    } else {
      console.info(`[YouTube API Warning] Bypassing general API notification: ${errorMsg}`);
    }

    if (apiKey && apiKey.trim() !== "") {
      return [];
    }
    return generateMockVideos(regionCode, categoryId, resolvedFormat);
  }
}

/**
 * 영화 카테고리 전용 수집 로직 (Strict Category Match & 임메모리 캐싱 연계)
 */
export async function fetchMovieTrendingVideos(apiKey: string): Promise<YouTubeVideo[]> {
  return fetchTrendingVideos(apiKey, "1", "KR", "video");
}
