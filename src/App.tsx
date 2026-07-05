import { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  Youtube,
  Globe,
  TrendingUp,
  Search,
  Newspaper,
  ExternalLink,
  Clock,
  ChevronRight,
  RefreshCw,
  BookOpen,
  MessageSquare,
} from "lucide-react";
import { YouTubeVideo } from "./types";
import { checkIsShorts, isKoreanVideo, parseISO8601Duration } from "./utils/youtube";
import Header from "./components/Header";
import VideoCard from "./components/VideoCard";
import VideoModal from "./components/VideoModal";
import CategoryFilter from "./components/CategoryFilter";

const API_BASE_URL = import.meta.env.VITE_API_URL || "";

export default function App() {
  // 1. 다크모드 상태 관리 (로컬스토리지 및 미디어 쿼리 연동)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem("theme");
    if (saved) return saved === "dark";
    if (typeof window !== "undefined") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches;
    }
    return false;
  });

  // 2. URL 파라미터와 동기화된 카테고리 및 지역 상태
  const [activeCategory, setActiveCategory] = useState<string>("0");
  const [countryGroup, setCountryGroup] = useState<"KR" | "FOREIGN">("KR");
  const [selectedForeignRegion, setSelectedForeignRegion] = useState<"ALL" | "US" | "JP">("ALL");

  // 3. 비디오 데이터, 로딩 및 에러 상태 관리
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorError, setErrorError] = useState<string | null>(null);
  const [selectedVideo, setSelectedVideo] = useState<YouTubeVideo | null>(null);

  // 4. 외부 재생 오류가 발생한 비디오 ID 리스트 (로컬스토리지 저장 및 실시간 필터링)
  const [unplayableVideoIds, setUnplayableVideoIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("unplayable_video_ids");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // 5. 인기 급상승 동영상(youtube) vs 실시간 검색어(trends) 분류 탭 상태 관리
  const [activeTab, setActiveTab] = useState<"youtube" | "trends">("youtube");
  const [trends, setTrends] = useState<any[]>([]);
  const [selectedTrend, setSelectedTrend] = useState<any | null>(null);
  const [trendDetails, setTrendDetails] = useState<{ naver: any[]; google: any[] }>({ naver: [], google: [] });
  const [popularNews, setPopularNews] = useState<any[]>([]);
  const [isTrendsLoading, setIsTrendsLoading] = useState<boolean>(false);
  const [isTrendNewsLoading, setIsTrendNewsLoading] = useState<boolean>(false);
  const [isPopularNewsLoading, setIsPopularNewsLoading] = useState<boolean>(false);
  const [trendsError, setTrendsError] = useState<string | null>(null);
  const [mobileNewsTab, setMobileNewsTab] = useState<"naver" | "google">("naver");
  const [secondsToUpdate, setSecondsToUpdate] = useState<number>(300);
  const selectedTrendRef = useRef<any>(null);

  useEffect(() => {
    selectedTrendRef.current = selectedTrend;
  }, [selectedTrend]);

  const handleMarkAsUnplayable = (videoId: string) => {
    if (!videoId) return;
    setUnplayableVideoIds((prev) => {
      if (prev.includes(videoId)) return prev;
      const updated = [...prev, videoId];
      try {
        localStorage.setItem("unplayable_video_ids", JSON.stringify(updated));
      } catch (err) {
        console.error("Failed to save unplayable video list:", err);
      }
      return updated;
    });
  };

  // 다크모드 주입 설정 효과
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("theme", "light");
    }
  }, [darkMode]);

  // URL 파라미터 읽기 (초기 로드 시 및 뒤로가기/앞으로가기 시 작동)
  useEffect(() => {
    const syncParamsWithUrl = () => {
      const params = new URLSearchParams(window.location.search);
      let categoryFromUrl = params.get("category") || "0";
      if (categoryFromUrl === "10") {
        categoryFromUrl = "0";
      }
      const groupFromUrl = (params.get("group") as "KR" | "FOREIGN") || "KR";
      const subRegionFromUrl = (params.get("subRegion") as "ALL" | "US" | "JP") || "ALL";

      setActiveCategory(categoryFromUrl);
      setCountryGroup(groupFromUrl);
      setSelectedForeignRegion(subRegionFromUrl);
    };

    // 첫 실행
    syncParamsWithUrl();

    // popstate 이벤트 리스너 등록으로 기기 탐색 제어 완벽 보장
    window.addEventListener("popstate", syncParamsWithUrl);
    return () => window.removeEventListener("popstate", syncParamsWithUrl);
  }, []);

  // 로컬 비디오 필터 일체화 정의
  const runLocalVideoFilter = (rawList: YouTubeVideo[]) => {
    const seen = new Set<string>();
    return rawList.filter((video) => {
      if (!video || !video.id) return false;
      if (seen.has(video.id)) return false;
      seen.add(video.id);

      const isShort = checkIsShorts(video);
      const isUnplayable = unplayableVideoIds.includes(video.id);
      if (isShort || isUnplayable) return false;

      // 컬쳐 & 라이프 카테고리인 경우 shorts 및 짧은(short) 영상 추가 강력 차단
      if (activeCategory === "CULTURE_LIFE") {
        const titleLower = video.title.toLowerCase();
        const channelLower = video.channelTitle.toLowerCase();
        const descLower = (video.description || "").toLowerCase();
        const tagsJoined = (video.tags || []).join(" ").toLowerCase();

        // 1) 제목, 채널명, 설명, 태그에 shorts, short, 쇼츠, 숏폼, 릴스, 틱톡 등의 키워드가 포함되면 제외
        const hasShortKeyword = [
          "shorts", "short", "쇼츠", "숏폼", "세로캠", "세로영상", "세로 직캠", "세로직캠", "세로라이브", "세로 라이브", "tiktok", "틱톡", "reels", "릴스"
        ].some(kw => titleLower.includes(kw) || channelLower.includes(kw) || descLower.includes(kw) || tagsJoined.includes(kw));

        if (hasShortKeyword) {
          return false;
        }

        // 2) 재생 시간이 120초(2분) 이하인 영상도 짧은 영상으로 분류하여 컬쳐 & 라이프 카테고리에서 제외
        const durationSec = video.duration ? parseISO8601Duration(video.duration) : 0;
        if (durationSec > 0 && durationSec <= 120) {
          return false;
        }
      }

      //      // 종합 카테고리("0")인 경우, 단순 고정 스크린샷 음원 등 필터링 차단 (실제 동적 볼거리가 있는 MV, 무대 등만 남김)
      if (activeCategory === "0") {
        const lowerTitle = video.title.toLowerCase();
        const lowerChannel = video.channelTitle.toLowerCase();
        const lowerDesc = (video.description || "").toLowerCase();

        // 1) 공식 '주제(- Topic)' 채널 배제
        const isTopicOrStaticChannel = 
          lowerChannel.includes("- topic") || 
          lowerChannel.includes(" - topic") || 
          lowerChannel.includes("- 주제") || 
          lowerChannel.includes(" - 주제");

        if (isTopicOrStaticChannel) {
          return false;
        }

        const isStaticMusic = [
          "official audio", "audio", "lyrics", "lyric", "가사", "자막", "playlist", "플레이리스트", "플리", 
          "1시간", "연속듣기", "반복재생", "노래모음", "곡 모음", "album", "수록곡", "bgm", "instrumental", 
          "inst", "mr", "반주", "오디오", "음원", "visualizer", "비주얼라이저", "soundtrack", "ost", "오에스티",
          "음악감상", "track"
        ].some(kw => lowerTitle.includes(kw) || lowerDesc.includes(kw));

        const isTrueDynamicVideo = [
          "mv", "m/v", "music video", "뮤직비디오", "official mv", "official m/v", "official video",
          "performance", "퍼포먼스", "안무연습", "dance practice", "안무 영상", "stage", "live", 
          "first take", "킬링보이스", "killing voice", "직캠", "fancam", "무대", "방송", "가요제",
          "축제", "festival", "concert", "콘서트", "show", "쇼"
        ].some(kw => lowerTitle.includes(kw));

        const isMusicRelated = video.categoryId === "10" || lowerTitle.includes("music video") || lowerTitle.includes("official audio") || lowerTitle.includes("official track");

        if (isMusicRelated) {
          if (isStaticMusic || !isTrueDynamicVideo) {
            const isPureMv = (lowerTitle.includes("official mv") || lowerTitle.includes("m/v") || lowerTitle.includes("music video") || lowerTitle.includes("뮤직비디오"))
               && !lowerTitle.includes("audio") 
               && !lowerTitle.includes("lyrics") 
               && !lowerTitle.includes("lyric");

            const isPurePerformance = (lowerTitle.includes("performance") || lowerTitle.includes("dance practice") || lowerTitle.includes("안무연습"))
              && !lowerTitle.includes("lyrics")
              && !lowerTitle.includes("가사");

            if (!isPureMv && !isPurePerformance) {
              return false;
            }
          }
        }
      }

      // 음악 카테고리("10")인 경우, 오로지 음악 관련 영상(뮤직비디오(MV), 라이브, 콘서트, 무대, 퍼포먼스, 댄스, 보컬 등)만 정확하게 분류해서 노출
      if (activeCategory === "10") {
        const lowerTitle = video.title.toLowerCase();
        const lowerChannel = video.channelTitle.toLowerCase();
        const lowerDesc = (video.description || "").toLowerCase();
        const tagsJoined = (video.tags || []).join(" ").toLowerCase();

        // 0) 오리지널 카테고리가 뉴스/정치("25"), 게임("20"), 스포츠("17") 등 명백히 음악과 무관한 경우 즉시 차단
        const forbiddenOriginalCategories = ["25", "20", "17", "15", "19", "26", "27", "28", "29"];
        if (forbiddenOriginalCategories.includes(video.categoryId)) {
          return false;
        }

        // 1) 뉴스, 시사, 정치, 보도 등 확실한 무관 장르 절대 차단 (주요 방송사 및 정치/시사 키워드 원천 차단)
        const isNewsOrPoliticsOrNonMusic = [
          "뉴스", "news", "보도", "브리핑", "속보", "정치", "국회", "의원", "대통령", "선거", "시사", "토론", "yoon",
          "윤석열", "이재명", "한동훈", "조국", "여당", "야당", "정당", "검찰", "경찰", "법원", "재판", "사건", "사고",
          "외교", "정상회담", "북한", "미사일", "군사", "전쟁", "경제", "금리", "주식", "부동산", "날씨", "기상", "재난", "특검",
          "ytn", "mbn", "연합뉴스", "jtbc news", "sbs 뉴스", "kbs 뉴스", "기자", "gisa", "앵커", "anchor", "아나운서", "대변인",
          "게임", "game", "플레이", "playthrough", "공략", "먹방", "mukbang", "요리", "cooking", "다큐", "다큐멘터리", "docu",
          "스포츠", "sports", "축구", "야구", "농구", "골프", "vlog", "브이로그", "일상", "토크쇼", "talkshow", "상황극", "개그", "코미디"
        ].some(kw => lowerTitle.includes(kw) || lowerChannel.includes(kw));

        if (isNewsOrPoliticsOrNonMusic) {
          return false;
        }

        // 2) 음악 무관 대표 예능/코미디/리뷰 채널 무조건 차단
        const isEntertainmentOrComedyChannel = [
          "뜬뜬", "ddeun", "숏박스", "shotbox", "충tv", "빠니보틀", "곽튜브", "침착맨", "잇섭", "itsub", 
          "슈카월드", "홍진경", "공부왕찐천재", "워크맨", "workman", "피식대학", "psick", "장사의 신", "장사의신", 
          "미미미누", "빠더너스"
        ].some(ch => lowerChannel.includes(ch));

        if (isEntertainmentOrComedyChannel) {
          return false;
        }

        // ★★★ 오리지널 유튜브 카테고리가 '음악(10)'인 경우에는 과도한 키워드 필터링으로 차단하지 않고 원천 보장하여 우선 표시합니다!
        if (video.categoryId === "10") {
          return true;
        }

        // 3) 음악 카테고리가 요구하는 핵심 음악 타입 정의
        // (뮤직비디오(MV), 라이브, 콘서트, 무대, 퍼포먼스, 댄스, 보컬 등)
        const isMusicVideo = [
          "mv", "m/v", "music video", "뮤직비디오", "official mv", "official m/v", "official music video"
        ].some(kw => lowerTitle.includes(kw));

        const isPerformanceOrStage = [
          "무대", "stage", "퍼포먼스", "performance", "댄스", "dance", "안무", "practice", "직캠", "fancam", "가요제", "댄스 연습", "춤"
        ].some(kw => lowerTitle.includes(kw));

        // 단독으로 라이브/live만 있는 경우는 제외 (음악 핵심 키워드가 동반되거나 혹은 원래 카테고리가 10인 경우만 허용)
        const hasBroadcastingLive = ["live", "라이브"].some(kw => lowerTitle.includes(kw));
        const hasMusicKeywords = [
          "콘서트", "concert", "보컬", "vocal", "노래", "singing", "singer", "가수", "음악", "music", "mv", "m/v", 
          "뮤직비디오", "무대", "stage", "공연", "performance", "댄스", "dance", "안무", "practice", "killing voice", 
          "킬링보이스", "first take", "가창", "연주", "음원", "송", "song", "커버", "cover", "악기", "ost", "오에스티",
          "band", "밴드", "festival", "축제", "fancam", "직캠", "클래식", "classic", "오케스트라", "orchestra", "피아노", "piano"
        ].some(kw => lowerTitle.includes(kw) || tagsJoined.includes(kw));

        const isLiveOrConcertOrVocal = [
          "콘서트", "concert", "보컬", "vocal", "노래", "singing", "singer", "가수", 
          "killing voice", "킬링보이스", "first take", "가창", "연주", "음원", "송", "song", "커버", "cover", "악기"
        ].some(kw => lowerTitle.includes(kw)) || (hasBroadcastingLive && hasMusicKeywords);

        // 4) 유명 아티스트 매칭 검사 (필터링 정확성 극대화)
        const musicArtists = [
          "rose", "rosé", "bts", "blackpink", "newjeans", "ive", "aespa", "le sserafim", "twice", "seventeen", 
          "stray kids", "itzy", "nct", "red velvet", "g-idle", "iu", "아이유", "babymonster", "illit", "riize", 
          "zerobaseone", "zb1", "tws", "plave", "day6", "qwer", "bibi", "jennie", "lisa", "jisoo", "wonyoung", 
          "karina", "winter", "taeyeon", "태연", "임영웅", "lim young woong", "sg워너비", "sg wannabe", "bruno mars", 
          "billie eilish", "taylor swift", "sabrina carpenter", "ariana grande", "coldplay", "eminem", "drake", 
          "the weeknd", "yoasobi", "ado", "kenshi yonezu", "요네즈 켄시", "charlie puth", "justin bieber", "ed sheeran",
          "볼빨간사춘기", "악뮤", "akmu", "성시경", "박효신", "이효리", "비비", "지코", "zico"
        ].some(art => lowerTitle.includes(art) || lowerChannel.includes(art) || tagsJoined.includes(art));

        // 타 카테고리(예: 24)에서 섞여 들어오는 비디오들은 음악 핵심 타입에 해당하거나 아티스트 매칭이 되는 경우만 보장합니다.
        const isAestheticMusicType = isMusicVideo || isPerformanceOrStage || isLiveOrConcertOrVocal;

        if (!isAestheticMusicType && !musicArtists) {
          return false;
        }

        // 5) 1시간 연속듣기, 플레이리스트, 플리 등 정적 음원 모음은 제외 (롱폼/비디오 위주 감상)
        const isStaticPlaylist = [
          "playlist", "플레이리스트", "플리", "1시간", "연속듣기", "반복재생", "노래모음", "곡 모음", "수록곡", "bgm", "instrumental"
        ].some(kw => lowerTitle.includes(kw));

        if (isStaticPlaylist && !isMusicVideo && !isPerformanceOrStage) {
          return false;
        }
      }

      // 뉴스/정치 카테고리("25")인 경우, 오로지 뉴스/정치 관련 영상만 정확하게 분류해서 노출
      if (activeCategory === "25") {
        if (video.categoryId !== "25") {
          return false;
        }

        // 실시간, live 영상 제외
        const lowerTitle = video.title.toLowerCase();
        const lowerDesc = (video.description || "").toLowerCase();
        const isLive = [
          "live", "라이브", "실시간", "생중계", "생방송", "streaming", "스트리밍", "24시간", "24h"
        ].some(kw => lowerTitle.includes(kw) || lowerDesc.includes(kw));

        if (isLive) {
          return false;
        }
      }

      // 한국 인기동영상 탭(KR)과 외국 인기동영상 탭에 대한 철저한 국가 분류 필터링
      if (countryGroup === "KR") {
        // 한국 인기동영상인 경우 엄격히 한국 영상만 노출
        if (!isKoreanVideo(video)) {
          return false;
        }
      } else {
        // 외국 인기동영상인 경우 한국 영상은 전부 배제
        if (isKoreanVideo(video)) {
          return false;
        }
        if (selectedForeignRegion !== "ALL" && video.regionCode && video.regionCode !== selectedForeignRegion) {
          return false;
        }
      }

      return true;
    });
  };

  // 1시간 주기 캐싱 서버 API 동기화 패칭 및 수량 부족 시 수집 범위 능동 확장 로직
  useEffect(() => {
    if (activeTab !== "youtube") return;

    const fetchCachedVideosFromServer = async () => {
      setIsLoading(true);
      setVideos([]);
      setErrorError(null);

      const targetLimit = activeCategory === "10" ? 30 : 50;

      const fetchVideosForCategory = async (cat: string) => {
        if (countryGroup === "KR") {
          const url = `${API_BASE_URL}/api/videos?category=${cat}&region=KR`;
          const response = await fetch(url);
          if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.error || `HTTP error! status: ${response.status}`);
          }
          const resData = await response.json();
          return resData.videos || [];
        } else {
          // FOREIGN (외국)인 경우
          if (selectedForeignRegion === "ALL") {
            const [usRes, jpRes] = await Promise.all([
              fetch(`${API_BASE_URL}/api/videos?category=${cat}&region=US`),
              fetch(`${API_BASE_URL}/api/videos?category=${cat}&region=JP`)
            ]);
            
            let usVideos: YouTubeVideo[] = [];
            let jpVideos: YouTubeVideo[] = [];
            
            if (usRes.ok) {
              const d = await usRes.json();
              usVideos = d.videos || [];
            }
            if (jpRes.ok) {
              const d = await jpRes.json();
              jpVideos = d.videos || [];
            }
            
            const merged: YouTubeVideo[] = [];
            const seenIds = new Set<string>();
            const maxLen = Math.max(usVideos.length, jpVideos.length);
            for (let i = 0; i < maxLen; i++) {
              if (i < usVideos.length) {
                const video = usVideos[i];
                if (!seenIds.has(video.id)) {
                  seenIds.add(video.id);
                  merged.push(video);
                }
              }
              if (i < jpVideos.length) {
                const video = jpVideos[i];
                if (!seenIds.has(video.id)) {
                  seenIds.add(video.id);
                  merged.push(video);
                }
              }
            }
            return merged;
          } else {
            const url = `${API_BASE_URL}/api/videos?category=${cat}&region=${selectedForeignRegion}`;
            const response = await fetch(url);
            if (!response.ok) {
              const errData = await response.json().catch(() => ({}));
              throw new Error(errData.error || `HTTP error! status: ${response.status}`);
            }
            const resData = await response.json();
            return resData.videos || [];
          }
        }
      };

      try {
        // 1. 선택된 기본 카테고리 패칭 수행 (음악 카테고리인 경우 10과 24 모두 패칭하여 전량 취합 후 병합)
        let primaryVideos: YouTubeVideo[] = [];
        if (activeCategory === "10") {
          const [musicVideos, entVideos] = await Promise.all([
            fetchVideosForCategory("10"),
            fetchVideosForCategory("24")
          ]);
          const seenIds = new Set<string>();
          for (const v of musicVideos) {
            if (!seenIds.has(v.id)) {
              seenIds.add(v.id);
              primaryVideos.push(v);
            }
          }
          for (const v of entVideos) {
            if (!seenIds.has(v.id)) {
              seenIds.add(v.id);
              primaryVideos.push(v);
            }
          }
        } else {
          primaryVideos = await fetchVideosForCategory(activeCategory);
        }
        let currentFiltered = runLocalVideoFilter(primaryVideos);

        // 2. 만약 필터링 거친 최종 노출량이 목표 목표 수량(음악 20개, 컬처 50개 등)보다 부족할 시,
        // 데이터 가져오는 범위를 종합 "0" 카테고리로 넓혀 추가 수집하여 완벽 충원
        // 단, 음악 카테고리("10")는 종합 카테고리("0")와 철저히 독립적으로 분리하여 어떤 경우에도 종합 비디오가 섞여 들어오지 않도록 차단합니다.
        if (currentFiltered.length >= targetLimit || activeCategory === "0" || activeCategory === "10" || activeCategory === "25") {
          setVideos(primaryVideos);
        } else {
          console.log(`[Data Expansion] Active Category ${activeCategory} has only ${currentFiltered.length} valid videos (Target: ${targetLimit}). Expanding fetch range with Category "0"...`);
          
          const expansionVideos = await fetchVideosForCategory("0");
          
          const mergedRawList = [...primaryVideos];
          const primaryIds = new Set(primaryVideos.map(v => v.id));

          // 현재 카테고리에 적합한 장르일수록 최상단에 마운트하여 연관성 보강
          for (const extVideo of expansionVideos) {
            if (!primaryIds.has(extVideo.id)) {
              if (activeCategory === "10") {
                const titleLower = extVideo.title.toLowerCase();
                const isMusicRelated = extVideo.categoryId === "10" || 
                  ["mv", "m/v", "music", "노래", "가요", "뮤직비디오", "라이브", "live", "무대", "가수", "음원", "performance", "퍼포먼스", "안무", "dance"].some(kw => titleLower.includes(kw));
                if (isMusicRelated) {
                  mergedRawList.push(extVideo);
                  primaryIds.add(extVideo.id);
                }
              } else if (activeCategory === "CULTURE_LIFE") {
                const subCats = ["1", "2", "15", "17", "19", "22", "23", "24", "26", "27", "28", "29", "32", "33", "34", "35", "36", "37", "38", "39", "40", "41", "43"];
                if (subCats.includes(extVideo.categoryId)) {
                  mergedRawList.push(extVideo);
                  primaryIds.add(extVideo.id);
                }
              } else {
                if (extVideo.categoryId === activeCategory) {
                  mergedRawList.push(extVideo);
                  primaryIds.add(extVideo.id);
                }
              }
            }
          }

          // 위 과정을 거치고도 목표 규격보다 미달일 경우, 일반 최고 인기 콘텐츠들까지 마저 추가하여 끝까지 전량 충원
          for (const extVideo of expansionVideos) {
            if (!primaryIds.has(extVideo.id)) {
              mergedRawList.push(extVideo);
              primaryIds.add(extVideo.id);
            }
          }

          setVideos(mergedRawList);
        }
      } catch (err: any) {
        console.error("Error loading videos from server cache:", err);
        setErrorError(err.message || "서버 캐시 데이터를 연동 중 오류가 발생했습니다.");
      } finally {
        setIsLoading(false);
      }
    };

    fetchCachedVideosFromServer();
  }, [activeCategory, countryGroup, selectedForeignRegion, unplayableVideoIds, activeTab]);

  // 실시간 검색어 및 상세 정보(네이버/구글) 5분 간격 자동 업데이트 연동 함수
  const refreshTrendsAndDetails = async (isAuto: boolean = false) => {
    if (!isAuto) {
      setIsTrendsLoading(true);
    }
    setTrendsError(null);
    try {
      // 1. 구글 실시간 급상승 검색어 가져오기 (5분 간격 자동 업데이트)
      const res = await fetch(`${API_BASE_URL}/api/trends`);
      if (!res.ok) throw new Error("실시간 검색어 피드를 불러오는 데 실패했습니다.");
      const data = await res.json();
      const list = data.trends || [];
      setTrends(list);

      // 2. 현재 선택된 검색어가 새 리스트에 있는지 확인 및 갱신
      let activeKeyword = "";
      if (list.length > 0) {
        const currentSelected = selectedTrendRef.current;
        const found = list.find((t: any) => t.keyword === currentSelected?.keyword);
        if (found) {
          setSelectedTrend(found);
          activeKeyword = found.keyword;
        } else {
          setSelectedTrend(list[0]);
          activeKeyword = list[0].keyword;
        }
      }

      // 3. 네이버 검색 API 및 구글 뉴스 실시간 5분 간격 자동 업데이트 연동 실행
      if (activeKeyword) {
        setIsTrendNewsLoading(true);
        const detailsRes = await fetch(`${API_BASE_URL}/api/search-details?q=${encodeURIComponent(activeKeyword)}`);
        if (detailsRes.ok) {
          const detailsData = await detailsRes.json();
          setTrendDetails({
            naver: detailsData.naver || [],
            google: detailsData.google || []
          });
        }
        setIsTrendNewsLoading(false);
      }

      // 4.가장 실시간으로 인기 있는 뉴스 리스트 가져오기 (10위까지)
      setIsPopularNewsLoading(true);
      try {
        const popNewsRes = await fetch(`${API_BASE_URL}/api/news`);
        if (popNewsRes.ok) {
          const popNewsData = await popNewsRes.json();
          
          // 실시간/라이브 영상 제외 필터 적용
          const isExcludeNews = (title: string, snippet: string = "") => {
            const combined = (title + " " + (snippet || "")).toLowerCase();
            const patterns = [
              /\[영상\]/,
              /\(영상\)/,
              /\[라이브\]/,
              /\(라이브\)/,
              /\[live\]/i,
              /\(live\)/i,
              /동영상/,
              /실시간\s*영상/,
              /라이브\s*영상/,
              /실시간\s*생중계/,
              /실시간\s*스트리밍/,
              /실시간\s*중계/,
              /라이브\s*방송/,
              /영상뉴스/,
              /영상\s*뉴스/,
              /영상보도/,
              /영상\s*보도/
            ];
            return patterns.some(pattern => pattern.test(combined));
          };

          const rawNews = popNewsData.news || [];
          const filteredNews = rawNews.filter((n: any) => !isExcludeNews(n.title, n.snippet || ""));
          setPopularNews(filteredNews);
        }
      } catch (err) {
        console.error("Failed to fetch real-time popular news:", err);
      } finally {
        setIsPopularNewsLoading(false);
      }
    } catch (err: any) {
      console.error("Failed to auto-update trends and details:", err);
      setTrendsError(err.message || "실시간 자동 업데이트 중 오류가 발생했습니다.");
    } finally {
      if (!isAuto) {
        setIsTrendsLoading(false);
      }
    }
  };

  // 1. 최초 진입 및 5분 자동 업데이트 카운트다운 타이머 이펙트
  useEffect(() => {
    if (activeTab !== "trends") return;

    // 첫 진입 시 즉시 1회 완벽 갱신 실행
    refreshTrendsAndDetails();
    setSecondsToUpdate(300);

    // 1초 단위 인터벌 카운트다운
    const countdownInterval = setInterval(() => {
      setSecondsToUpdate((prev) => {
        if (prev <= 1) {
          // 5분 도달 시: 구글 실시간 검색어 갱신 후 네이버/구글 뉴스 순차 자동 연동 패칭
          refreshTrendsAndDetails(true);
          return 300;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(countdownInterval);
  }, [activeTab]);

  // 2. 사용자가 임의로 실시간 검색어를 클릭 시 즉시 상세 소식 업데이트
  useEffect(() => {
    if (activeTab !== "trends" || !selectedTrend) return;

    const fetchNewsForTrend = async () => {
      setIsTrendNewsLoading(true);
      try {
        const query = selectedTrend.keyword;
        const res = await fetch(`${API_BASE_URL}/api/search-details?q=${encodeURIComponent(query)}`);
        if (!res.ok) {
          throw new Error("관련 검색 상세 소식을 불러오는 데 실패했습니다.");
        }
        const data = await res.json();
        setTrendDetails({
          naver: data.naver || [],
          google: data.google || []
        });
      } catch (err) {
        console.error("Failed to fetch trend details:", err);
      } finally {
        setIsTrendNewsLoading(false);
      }
    };

    fetchNewsForTrend();
  }, [activeTab, selectedTrend]);

  // 카테고리/지역 필터 업데이트 시 URL 파라미터 갱신 후 상태 업데이트
  const handleFilterChange = (
    category: string,
    group: "KR" | "FOREIGN",
    subRegion: "ALL" | "US" | "JP"
  ) => {
    setActiveCategory(category);
    setCountryGroup(group);
    setSelectedForeignRegion(subRegion);

    const url = new URL(window.location.href);
    url.searchParams.set("category", category);
    url.searchParams.set("group", group);
    url.searchParams.set("subRegion", subRegion);
    window.history.pushState({}, "", url.toString());
  };

  const toggleDarkMode = () => {
    setDarkMode((prev) => !prev);
  };

  const displayLimit = activeCategory === "10" ? 30 : 50;
  let filteredVideos = runLocalVideoFilter(videos);
  
  // 조회수 / 업로드 시간(경과 시간(hours)) 기준으로 내림차순 정렬
  filteredVideos = [...filteredVideos].sort((a, b) => {
    const publishedA = new Date(a.publishedAt).getTime();
    const publishedB = new Date(b.publishedAt).getTime();
    const now = Date.now();
    
    // 최소 1시간을 보장하여 과도한 가중치나 분모가 0이 되는 상황 방지
    const elapsedHoursA = Math.max((now - publishedA) / (1000 * 60 * 60), 1);
    const elapsedHoursB = Math.max((now - publishedB) / (1000 * 60 * 60), 1);
    
    const scoreA = (a.viewCount || 0) / elapsedHoursA;
    const scoreB = (b.viewCount || 0) / elapsedHoursB;
    
    return scoreB - scoreA;
  });
  
  filteredVideos = filteredVideos.slice(0, displayLimit);

  // 네이버 검색 소식 유도리 있게 블로그 2~3개, 카페 2~3개로 합계 5개 맞춤형 정렬
  const getBalancedNaver = (naverItems: any[]) => {
    if (!naverItems || naverItems.length === 0) return [];
    
    // 날짜 역순(최신순) 정렬 헬퍼
    const sortByDateDesc = (a: any, b: any) => {
      if (a.date === "방금 전" && b.date !== "방금 전") return -1;
      if (b.date === "방금 전" && a.date !== "방금 전") return 1;
      if (a.date === "방금 전" && b.date === "방금 전") return 0;
      return b.date.localeCompare(a.date);
    };

    const blogs = [...naverItems].filter(item => item.type === "blog").sort(sortByDateDesc);
    const cafes = [...naverItems].filter(item => item.type === "cafe").sort(sortByDateDesc);

    // 기본 목표: 블로그 3개, 카페 2개로 총 5개
    let targetBlogs = 3;
    let targetCafes = 2;

    if (blogs.length < 3) {
      targetBlogs = blogs.length;
      targetCafes = Math.min(5 - targetBlogs, cafes.length);
    } else if (cafes.length < 2) {
      targetCafes = cafes.length;
      targetBlogs = Math.min(5 - targetCafes, blogs.length);
    }

    const selectedBlogs = blogs.slice(0, targetBlogs);
    const selectedCafes = cafes.slice(0, targetCafes);

    // 블로그와 카페에서 가장 최근 글들을 합치기
    const finalItems = [...selectedBlogs, ...selectedCafes];

    // 만약 목표 수량 합이 5개 미만인 경우 나머지 풀에서 최신순으로 채우기
    if (finalItems.length < Math.min(5, naverItems.length)) {
      const remainingBlogs = blogs.slice(targetBlogs);
      const remainingCafes = cafes.slice(targetCafes);
      const pool = [...remainingBlogs, ...remainingCafes].sort(sortByDateDesc);
      const fillCount = Math.min(5, naverItems.length) - finalItems.length;
      finalItems.push(...pool.slice(0, fillCount));
    }

    // 최종 5개 아이템을 완벽하게 최신 업로드 순서대로 한 번 더 정렬
    return finalItems.sort(sortByDateDesc).slice(0, 5);
  };

  const balancedNaverList = getBalancedNaver(trendDetails.naver);

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-neutral-900 transition-colors duration-300 dark:bg-[#121212] dark:text-neutral-100">
      
      {/* 1. 최상단 헤더 */}
      <Header
        darkMode={darkMode}
        toggleDarkMode={toggleDarkMode}
      />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* 2. 대메뉴 탭: 유튜브 인기 급상승 동영상 vs 실시간 검색어 트렌드 */}
        <div className="mb-8 flex justify-center">
          <div className="inline-flex items-center gap-1 bg-gray-100 p-1.5 rounded-2xl dark:bg-neutral-900 border border-gray-200/40 dark:border-neutral-800/40 shadow-inner">
            <button
              id="tab-youtube"
              onClick={() => setActiveTab("youtube")}
              className={`flex items-center gap-1.5 xs:gap-2 px-3 xs:px-5 sm:px-6 py-2.5 rounded-xl text-[11px] xs:text-xs sm:text-sm font-bold transition-all duration-200 active:scale-95 whitespace-nowrap ${
                activeTab === "youtube"
                  ? "bg-white text-red-600 shadow-sm font-black dark:bg-neutral-800 dark:text-red-400 border border-gray-200/30 dark:border-neutral-700/30"
                  : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
              }`}
            >
              <Youtube className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span>인기 급상승 동영상</span>
            </button>
            <button
              id="tab-trends"
              onClick={() => setActiveTab("trends")}
              className={`flex items-center gap-1.5 xs:gap-2 px-3 xs:px-5 sm:px-6 py-2.5 rounded-xl text-[11px] xs:text-xs sm:text-sm font-bold transition-all duration-200 active:scale-95 whitespace-nowrap ${
                activeTab === "trends"
                  ? "bg-white text-blue-600 shadow-sm font-black dark:bg-neutral-800 dark:text-blue-400 border border-gray-200/30 dark:border-neutral-700/30"
                  : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span>실시간 검색어</span>
            </button>
          </div>
        </div>

        {activeTab === "youtube" ? (
          <>
            {/* 카테고리 및 국가 필터 탭 네비게이션 */}
            <div className="mb-8 flex flex-col gap-5">
              {/* 분류 영역 */}
              <div className="flex flex-col gap-4 border-b border-gray-100 pb-5 dark:border-neutral-800/60 md:flex-row md:items-center md:justify-between">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  {/* 대분류: 대한민국 vs 외국 */}
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-black tracking-wider text-neutral-400 dark:text-neutral-500 uppercase shrink-0">
                      국가 분류
                    </span>
                    <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl dark:bg-neutral-900/80 border border-gray-200/40 dark:border-neutral-800/40 shadow-inner max-w-full overflow-x-auto scrollbar-none">
                      <button
                        id="group-kr"
                        onClick={() => handleFilterChange(activeCategory, "KR", "ALL")}
                        className={`flex items-center gap-1 px-2 xs:px-4 py-2 rounded-lg text-[10px] xs:text-xs font-bold transition-all duration-200 active:scale-95 whitespace-nowrap ${
                          countryGroup === "KR"
                            ? "bg-white text-neutral-900 shadow-sm font-black dark:bg-neutral-800 dark:text-white border border-gray-200/30 dark:border-neutral-700/30"
                            : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                        }`}
                      >
                        <span>🇰🇷</span>
                        <span>한국</span>
                      </button>
                      <button
                        id="group-foreign"
                        onClick={() => handleFilterChange(activeCategory, "FOREIGN", "ALL")}
                        className={`flex items-center gap-1 px-2 xs:px-4 py-2 rounded-lg text-[10px] xs:text-xs font-bold transition-all duration-200 active:scale-95 whitespace-nowrap ${
                          countryGroup === "FOREIGN"
                            ? "bg-white text-neutral-900 shadow-sm font-black dark:bg-neutral-800 dark:text-white border border-gray-200/30 dark:border-neutral-700/30"
                            : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                        }`}
                      >
                        <Globe className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />
                        <span>외국</span>
                      </button>
                    </div>
                  </div>

                  {/* 소분류: 외국의 세부 국가 선택 필터 (외국 탭이 활성화되었을 때만 표시) */}
                  {countryGroup === "FOREIGN" && (
                    <div className="flex items-center gap-2 pl-2 sm:border-l sm:border-gray-200 dark:sm:border-neutral-800 animate-fadeIn">
                      <span className="text-[10px] font-bold text-neutral-400 dark:text-neutral-500 uppercase shrink-0">
                        세부 국가
                      </span>
                      <div className="flex items-center gap-1 bg-gray-50 p-1 rounded-lg dark:bg-neutral-950/60 border border-gray-200/20 dark:border-neutral-800/20">
                        <button
                          id="subgroup-all"
                          onClick={() => handleFilterChange(activeCategory, "FOREIGN", "ALL")}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-all duration-150 ${
                            selectedForeignRegion === "ALL"
                              ? "bg-neutral-900 text-white dark:bg-neutral-850"
                              : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                          }`}
                        >
                          전체 외국
                        </button>
                        <button
                          id="subgroup-us"
                          onClick={() => handleFilterChange(activeCategory, "FOREIGN", "US")}
                          className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-all duration-150 ${
                            selectedForeignRegion === "US"
                              ? "bg-neutral-900 text-white dark:bg-neutral-850"
                              : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                          }`}
                        >
                          <span>🇺🇸</span>
                          <span>미국</span>
                        </button>
                        <button
                          id="subgroup-jp"
                          onClick={() => handleFilterChange(activeCategory, "FOREIGN", "JP")}
                          className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-all duration-150 ${
                            selectedForeignRegion === "JP"
                              ? "bg-neutral-900 text-white dark:bg-neutral-850"
                              : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                          }`}
                        >
                          <span>🇯🇵</span>
                          <span>일본</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 현재 로딩 정보 알림판 */}
                <div className="flex items-center gap-2">
                  {isLoading && (
                    <span className="flex items-center gap-1.5 text-xs text-red-500 font-extrabold dark:text-red-400 animate-pulse">
                      <Sparkles className="h-3.5 w-3.5 animate-spin" />
                      {countryGroup === "KR"
                        ? "대한민국"
                        : selectedForeignRegion === "ALL"
                        ? "해외 전체"
                        : selectedForeignRegion === "US"
                        ? "미국"
                        : "일본"}{" "}
                      인기 급상승 순위 패칭 중...
                    </span>
                  )}
                </div>
              </div>

              <CategoryFilter
                activeCategory={activeCategory}
                onCategoryChange={(catId) => handleFilterChange(catId, countryGroup, selectedForeignRegion)}
              />
            </div>

            {/* 비디오 그리드 바디 */}
            {errorError ? (
              <div className="my-10 flex flex-col items-center justify-center rounded-2xl border border-red-100 bg-red-50/50 p-8 text-center dark:border-red-950/20 dark:bg-red-950/10">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400">
                  <Youtube className="h-6 w-6" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-neutral-900 dark:text-white">서버 데이터 동기화 지연</h3>
                <p className="mt-2.5 max-w-md text-xs text-neutral-500 dark:text-neutral-400">
                  {errorError}
                </p>
              </div>
            ) : (
              <>
                {isLoading ? (
                  /* 로딩 펄스 스켈레톤 홀더 */
                  <div className="grid gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {Array.from({ length: 8 }).map((_, index) => {
                      const isFeaturedSkeleton = index === 0;
                      if (isFeaturedSkeleton) {
                        return (
                          <div
                            key={index}
                            className="col-span-1 sm:col-span-2 lg:col-span-2 row-span-2 flex h-full min-h-[360px] flex-col justify-end overflow-hidden rounded-3xl border border-gray-200/60 bg-gray-150 p-6 shadow-sm dark:border-neutral-800/60 dark:bg-neutral-900/40 animate-pulse"
                          >
                            <div className="h-4 rounded bg-gray-200 dark:bg-neutral-800 mb-3 w-24" />
                            <div className="h-6 rounded bg-gray-200 dark:bg-neutral-800 mb-2 w-11/12" />
                            <div className="h-6 rounded bg-gray-200 dark:bg-neutral-800 mb-4 w-3/4" />
                            <div className="flex items-center gap-3">
                              <div className="h-7 w-7 rounded-full bg-gray-200 dark:bg-neutral-800" />
                              <div className="h-4 w-28 rounded bg-gray-200 dark:bg-neutral-800" />
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div
                          key={index}
                          className="col-span-1 flex flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-neutral-800/60 dark:bg-neutral-900/45 animate-pulse"
                        >
                          <div className="relative aspect-video w-full bg-gray-200 dark:bg-neutral-800" />
                          <div className="p-4.5 space-y-3 flex-1 flex flex-col justify-between">
                            <div className="space-y-2">
                              <div className="h-4.5 w-11/12 rounded bg-gray-200 dark:bg-neutral-800" />
                              <div className="h-4.5 w-2/3 rounded bg-gray-200 dark:bg-neutral-850" />
                            </div>
                            <div className="space-y-1.5 pt-2">
                              <div className="h-3 w-1/3 rounded bg-gray-200 dark:bg-neutral-850" />
                              <div className="h-3.5 w-1/2 rounded bg-gray-200 dark:bg-neutral-850" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : filteredVideos.length === 0 ? (
                  <div className="my-14 flex flex-col items-center justify-center p-8 text-center">
                    <Youtube className="h-10 w-10 text-neutral-300 dark:text-neutral-700 animate-bounce" />
                    <h3 className="mt-4 text-base font-semibold text-neutral-800 dark:text-neutral-200">
                      현재 표시할 수 있는 인기 영상이 없습니다
                    </h3>
                    <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                      서버에서 데이터를 캐시하는 도중 수집된 유효 인기 영상이 소멸 상태일 수 있습니다. 다른 카테고리나 국가를 선택해 보세요.
                    </p>
                  </div>
                ) : (
                  /* 실제 카드 갤러리 피드 */
                  <div className="grid gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {filteredVideos.map((video, index) => {
                      const isFeatured = index === 0;
                      return (
                        <div
                          key={video.id}
                          className={isFeatured ? "col-span-1 sm:col-span-2 lg:col-span-2 row-span-2" : "col-span-1"}
                        >
                          <VideoCard
                            video={video}
                            onSelect={(v) => {
                              if (!v || !v.id || v.id === "undefined") {
                                console.error("[CRITICAL] Video item does not contain a valid YouTube Video ID.", v);
                                return;
                              }
                              setSelectedVideo(v);
                            }}
                            index={index}
                            isFeatured={isFeatured}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          /* 실시간 검색어 가로 레이아웃 */
          <div className="flex flex-col gap-8 animate-fadeIn">
            {/* 상단 영역: 1위부터 10위까지 실시간 검색어 가로형 칩/배너 */}
            <div className="bg-white dark:bg-neutral-900 rounded-3xl p-5 border border-gray-150/80 dark:border-neutral-800/80 shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-gray-150 pb-3.5 dark:border-neutral-800">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-xl bg-blue-50/80 p-2 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400 border border-blue-100/30 dark:border-blue-900/30">
                    <TrendingUp className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-black tracking-tight text-neutral-800 dark:text-neutral-100">실시간 급상승 검색어</h2>
                    <p className="text-[11px] text-neutral-400 dark:text-neutral-500 font-bold">구글 실시간 주요 트렌드 1~10위</p>
                  </div>
                </div>
                

              </div>

              {isTrendsLoading ? (
                // 가로형 10개 스켈레톤 로더 (2줄)
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3 max-h-[300px] overflow-y-auto sm:max-h-none sm:overflow-visible pr-1 sm:pr-0 scrollbar-thin scrollbar-thumb-gray-200 dark:scrollbar-thumb-neutral-800">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="h-[50px] sm:h-[72px] w-full rounded-xl sm:rounded-2xl bg-gray-150/40 dark:bg-neutral-850/60 animate-pulse border border-gray-100/30 dark:border-neutral-800/20" />
                  ))}
                </div>
              ) : trendsError ? (
                <div className="rounded-2xl border border-red-100 bg-red-50/50 p-6 text-center dark:border-red-950/20 dark:bg-red-950/10">
                  <p className="text-sm text-red-500 font-bold">{trendsError}</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3 max-h-[300px] overflow-y-auto sm:max-h-none sm:overflow-visible pr-1 sm:pr-0 scrollbar-thin scrollbar-thumb-gray-200 dark:scrollbar-thumb-neutral-800">
                  {trends.slice(0, 10).map((trend) => {
                    const isSelected = selectedTrend?.keyword === trend.keyword;
                    return (
                       <button
                        key={trend.keyword}
                        onClick={() => {
                          setSelectedTrend(trend);
                          setSecondsToUpdate(300);
                        }}
                        className={`group flex items-center justify-between p-1.5 xs:p-2 sm:p-3 rounded-xl sm:rounded-2xl text-left border transition-all duration-300 active:scale-[0.97] w-full min-w-0 ${
                          isSelected
                            ? "bg-blue-50/20 dark:bg-blue-950/10 border-blue-500 dark:border-blue-500/80 shadow-md ring-1 ring-blue-500/20"
                            : "bg-gray-50/40 border-gray-100/80 hover:bg-white hover:border-gray-200 hover:shadow-sm dark:bg-neutral-900/30 dark:border-neutral-850/40. dark:hover:bg-neutral-800/50"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 sm:gap-2.5 overflow-hidden w-full min-w-0">
                          {/* 고품격 순위 배지 */}
                          <div className={`flex h-6 w-6 sm:h-7 sm:w-7 flex-shrink-0 items-center justify-center rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-black shadow-sm transition-all duration-200 ${
                            trend.rank === 1 ? "bg-gradient-to-br from-yellow-400 to-orange-500 text-white font-black scale-105" :
                            trend.rank === 2 ? "bg-gradient-to-br from-slate-300 to-slate-400 text-white font-black" :
                            trend.rank === 3 ? "bg-gradient-to-br from-amber-600 to-amber-700 text-white font-black" :
                            isSelected ? "bg-blue-600 text-white" : "bg-gray-200/70 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"
                          }`}>
                            {trend.rank}
                          </div>
                          <div className="flex flex-col overflow-hidden flex-1 min-w-0">
                            <span className={`text-[10px] sm:text-[11px] md:text-xs font-black transition-colors group-hover:text-blue-600 dark:group-hover:text-blue-400 break-all line-clamp-2 leading-tight ${
                              isSelected ? "text-blue-600 dark:text-blue-400" : "text-neutral-800 dark:text-neutral-200"
                            }`}>
                              {trend.keyword}
                            </span>
                            <span className="text-[8px] sm:text-[9px] text-neutral-400 font-bold dark:text-neutral-500 mt-0.5 truncate">
                              {trend.traffic}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 text-xs text-neutral-400 font-bold flex-shrink-0 ml-1">
                          {isSelected && (
                            <span className="text-[7px] text-blue-500 dark:text-blue-400 tracking-wider font-black bg-blue-50 dark:bg-blue-950/50 px-1 py-0.5 rounded-md border border-blue-100/20 dark:border-blue-900/20 animate-pulse">
                              ON
                            </span>
                          )}
                          <ChevronRight className="hidden sm:block h-3 w-3 text-neutral-300 dark:text-neutral-600" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 하단 영역: 네이버 블로그·카페와 구글 뉴스·소식을 병렬 가로 배열 */}
            <div className="flex flex-col gap-6">
              {selectedTrend && (
                /* 모바일/태블릿용 콤팩트 탭 선택 바 (lg 미만에서만 표시) */
                <div className="flex lg:hidden bg-gray-100 dark:bg-neutral-850 p-1.5 rounded-2xl border border-gray-200/40 dark:border-neutral-800/50">
                  <button
                    onClick={() => setMobileNewsTab("naver")}
                    className={`flex-1 flex items-center justify-center gap-2 py-3 px-3 rounded-xl text-xs font-black transition-all duration-300 ${
                      mobileNewsTab === "naver"
                        ? "bg-white dark:bg-neutral-900 text-emerald-600 dark:text-emerald-400 shadow-md scale-[1.01]"
                        : "text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-300"
                    }`}
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-md bg-emerald-500 text-[10px] font-black text-white">N</span>
                    네이버 소식 ({balancedNaverList.length})
                  </button>
                  <button
                    onClick={() => setMobileNewsTab("google")}
                    className={`flex-1 flex items-center justify-center gap-2 py-3 px-3 rounded-xl text-xs font-black transition-all duration-300 ${
                      mobileNewsTab === "google"
                        ? "bg-white dark:bg-neutral-900 text-blue-600 dark:text-blue-400 shadow-md scale-[1.01]"
                        : "text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-300"
                    }`}
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-md bg-blue-500 text-[10px] font-black text-white">G</span>
                    구글 뉴스 ({trendDetails.google.slice(0, 5).length})
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                {selectedTrend ? (
                  <>
                    {/* 왼쪽 영역: 네이버 블로그·카페 소식 (5개) */}
                    <div className={`flex flex-col gap-4 bg-white dark:bg-neutral-900 rounded-3xl p-5 border border-gray-150/80 dark:border-neutral-800/80 shadow-sm ${
                      mobileNewsTab === "naver" ? "block" : "hidden lg:block"
                    }`}>
                      <div className="flex items-center justify-between border-b border-gray-150 pb-3 dark:border-neutral-800">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500 text-[11px] font-black text-white shadow-sm shadow-emerald-500/20">N</span>
                          <div>
                            <h3 className="text-sm font-black text-neutral-800 dark:text-neutral-100">
                              네이버 블로그 · 카페 소식
                            </h3>
                          </div>
                        </div>
                        <span className="text-[10px] bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded-md border border-emerald-100/30 dark:border-emerald-900/20 font-black animate-pulse">
                          LIVE MATCH ({balancedNaverList.length})
                        </span>
                      </div>

                      {isTrendNewsLoading ? (
                        // 네이버 상세 로딩 스켈레톤
                        <div className="flex flex-col gap-4">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <div key={i} className="p-4 rounded-2xl bg-gray-50 border border-gray-100 dark:bg-neutral-950/10 dark:border-neutral-850 animate-pulse flex flex-col gap-2">
                              <div className="flex justify-between items-center">
                                <div className="h-4.5 w-24 rounded bg-gray-200 dark:bg-neutral-850" />
                                <div className="h-4 w-12 rounded bg-gray-200 dark:bg-neutral-850" />
                              </div>
                              <div className="h-5 w-3/4 rounded bg-gray-200 dark:bg-neutral-850 mt-1" />
                            </div>
                          ))}
                        </div>
                      ) : balancedNaverList.length === 0 ? (
                        <div className="flex flex-col items-center justify-center rounded-2xl border border-gray-100 bg-gray-50/50 py-16 px-6 text-center dark:border-neutral-800 dark:bg-neutral-900/20">
                          <MessageSquare className="h-10 w-10 text-neutral-300 dark:text-neutral-700 mb-3" />
                          <p className="text-sm text-neutral-500 font-medium dark:text-neutral-400">네이버 검색 소식을 불러올 수 없습니다.</p>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-4 max-h-[640px] overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-gray-200 dark:scrollbar-thumb-neutral-800">
                          {balancedNaverList.map((item, idx) => (
                            <a
                              key={idx}
                              href={item.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              referrerPolicy="no-referrer"
                              className="group p-4 rounded-2xl border border-gray-100/80 bg-white hover:border-emerald-200 dark:border-neutral-800 dark:bg-neutral-950/20 hover:shadow-md transition-all duration-300 flex flex-col gap-2.5"
                            >
                              <div className="flex items-center justify-between">
                                {/* 출처 및 타입 뱃지 */}
                                <div className="flex items-center gap-2 overflow-hidden">
                                  {item.type === "blog" ? (
                                    <span className="flex items-center gap-1 text-[9px] font-black px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-600 border border-emerald-100/40 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900/30">
                                      <BookOpen className="h-3 w-3" />
                                      블로그
                                    </span>
                                  ) : (
                                    <span className="flex items-center gap-1 text-[9px] font-black px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-100/40 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900/30">
                                      <MessageSquare className="h-3 w-3" />
                                      카페
                                    </span>
                                  )}
                                  <span className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 max-w-[150px] truncate">
                                    {item.author}
                                  </span>
                                </div>
                                <span className="flex items-center gap-1 text-[10px] text-neutral-400 dark:text-neutral-500 font-medium">
                                  <Clock className="h-3 w-3" />
                                  {item.date}
                                </span>
                              </div>

                              <h3 className="text-sm font-black leading-snug text-neutral-800 dark:text-neutral-100 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                                {item.title}
                              </h3>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 오른쪽 영역: 구글 뉴스·소식 (5개) */}
                    <div className={`flex flex-col gap-4 bg-white dark:bg-neutral-900 rounded-3xl p-5 border border-gray-150/80 dark:border-neutral-800/80 shadow-sm ${
                      mobileNewsTab === "google" ? "block" : "hidden lg:block"
                    }`}>
                      <div className="flex items-center justify-between border-b border-gray-150 pb-3 dark:border-neutral-800">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-500 text-[11px] font-black text-white shadow-sm shadow-blue-500/20">G</span>
                          <div>
                            <h3 className="text-sm font-black text-neutral-800 dark:text-neutral-100">
                              구글 뉴스 · 소식
                            </h3>
                          </div>
                        </div>
                        <span className="text-[10px] bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-md border border-blue-100/30 dark:border-blue-900/20 font-black">
                          NEWS REPORT (5)
                        </span>
                      </div>

                      {isTrendNewsLoading ? (
                        // 구글 상세 로딩 스켈레톤
                        <div className="flex flex-col gap-4">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <div key={i} className="p-4 rounded-2xl bg-gray-50 border border-gray-100 dark:bg-neutral-950/10 dark:border-neutral-850 animate-pulse flex flex-col gap-2">
                              <div className="flex justify-between items-center">
                                <div className="h-4.5 w-24 rounded bg-gray-200 dark:bg-neutral-850" />
                                <div className="h-4 w-12 rounded bg-gray-200 dark:bg-neutral-850" />
                              </div>
                              <div className="h-5 w-3/4 rounded bg-gray-200 dark:bg-neutral-850 mt-1" />
                            </div>
                          ))}
                        </div>
                      ) : trendDetails.google.length === 0 ? (
                        <div className="flex flex-col items-center justify-center rounded-2xl border border-gray-100 bg-gray-50/50 py-16 px-6 text-center dark:border-neutral-800 dark:bg-neutral-900/20">
                          <Newspaper className="h-10 w-10 text-neutral-300 dark:text-neutral-700 mb-3" />
                          <p className="text-sm text-neutral-500 font-medium dark:text-neutral-400">구글 뉴스 소식을 불러올 수 없습니다.</p>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-4 max-h-[640px] overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-gray-200 dark:scrollbar-thumb-neutral-800">
                          {trendDetails.google.slice(0, 5).map((news, idx) => (
                            <a
                              key={idx}
                              href={news.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              referrerPolicy="no-referrer"
                              className="group p-4 rounded-2xl border border-gray-100/80 bg-white hover:border-blue-200 dark:border-neutral-800 dark:bg-neutral-950/20 hover:shadow-md transition-all duration-300 flex flex-col gap-2.5"
                            >
                              <div className="flex items-center justify-between">
                                {/* 언론 매체 태그 */}
                                <span className="text-[10px] font-black px-2.5 py-1 rounded-lg bg-gray-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300 border border-gray-200/40 dark:border-neutral-700/40">
                                  {news.publisher}
                                </span>
                                <span className="flex items-center gap-1.5 text-[11px] text-neutral-400 dark:text-neutral-500 font-medium">
                                  <Clock className="h-3 w-3" />
                                  {news.pubDate ? new Date(news.pubDate).toLocaleDateString("ko-KR", { month: "short", day: "numeric" }) : "실시간"}
                                </span>
                              </div>

                              <h3 className="text-sm font-black leading-snug text-neutral-800 dark:text-neutral-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                {news.title}
                              </h3>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="col-span-1 lg:col-span-2 flex flex-col items-center justify-center rounded-3xl border border-gray-150 bg-white p-24 text-center dark:border-neutral-800 dark:bg-neutral-900/40 shadow-sm animate-pulse">
                    <Search className="h-12 w-12 text-blue-500/80 dark:text-blue-400/80 mb-4" />
                    <h3 className="text-base font-black text-neutral-800 dark:text-neutral-100 mb-1">분석할 검색어를 선택해 주세요</h3>
                    <p className="text-sm text-neutral-400 dark:text-neutral-500 max-w-sm font-bold leading-relaxed">
                      상단의 가로 실시간 급상승 검색어 중 하나를 클릭하면 네이버 블로그/카페와 구글 뉴스가 하단에 가로 방향으로 완벽하게 분류되어 동시 매핑됩니다.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* 실시간 속보 뉴스 TOP 10 */}
            <div className="bg-white dark:bg-neutral-900 rounded-3xl p-5 border border-gray-150/80 dark:border-neutral-800/80 shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-gray-150 pb-3.5 dark:border-neutral-800">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-xl bg-orange-50/80 p-2 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400 border border-orange-100/30 dark:border-orange-900/30">
                    <Newspaper className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-black tracking-tight text-neutral-800 dark:text-neutral-100">실시간 속보 뉴스 TOP 10</h2>
                    <p className="text-[11px] text-neutral-400 dark:text-neutral-500 font-bold">주요 속보 및 뉴스 리스트 입니다.</p>
                  </div>
                </div>
              </div>

              {isPopularNewsLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="h-[76px] w-full rounded-2xl bg-gray-150/40 dark:bg-neutral-850/60 animate-pulse border border-gray-100/30 dark:border-neutral-800/20" />
                  ))}
                </div>
              ) : popularNews.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-gray-150 bg-gray-50/50 py-10 px-6 text-center dark:border-neutral-800 dark:bg-neutral-900/20">
                  <p className="text-sm text-neutral-500 font-medium dark:text-neutral-400">실시간 속보 뉴스를 불러오는 중이거나 뉴스가 비어있습니다.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {popularNews.slice(0, 10).map((news, idx) => (
                    <a
                      key={idx}
                      href={news.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group p-3.5 rounded-2xl border border-gray-100/80 bg-gray-50/30 hover:border-blue-200 dark:border-neutral-850 dark:bg-neutral-900/20 hover:shadow-md transition-all duration-300 flex flex-col justify-between gap-2.5 min-w-0"
                    >
                      <div className="flex flex-col gap-2 min-w-0">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-black text-neutral-500 dark:text-neutral-400 w-4 flex-shrink-0">
                              {idx + 1}
                            </span>
                            <span className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 truncate">
                              {news.publisher}
                            </span>
                          </div>
                          <span className="flex items-center gap-1 text-[9px] text-neutral-400 dark:text-neutral-500 font-bold flex-shrink-0">
                            <Clock className="h-2.5 w-2.5" />
                            {news.pubDate ? new Date(news.pubDate).toLocaleDateString("ko-KR", { month: "short", day: "numeric" }) : "실시간"}
                          </span>
                        </div>

                        <h3 className="text-[11px] sm:text-xs font-black leading-snug text-neutral-800 dark:text-neutral-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors line-clamp-2 break-all">
                          {news.title}
                        </h3>
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <VideoModal
        video={selectedVideo}
        onClose={() => setSelectedVideo(null)}
        onPlayError={handleMarkAsUnplayable}
      />
    </div>
  );
}
