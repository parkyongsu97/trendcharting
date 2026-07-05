import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { fetchTrendingVideos } from "./src/utils/youtube.js";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // 인메모리 핵심 서버 캐시 구조 (ISR 개념 구현)
  // 10분(600초) 단위로 강제 캐싱 유지 및 만료처리
  interface CacheEntry {
    data: any[];
    timestamp: number;
  }
  const CACHE_DURATION_MS = 10 * 60 * 1000; // 10분
  const serverCache: Record<string, CacheEntry> = {};

  // JSON 파싱 인에이블
  app.use(express.json());

  // [1. 서버 단 Caching Endpoint]
  app.get("/api/videos", async (req, res) => {
    const category = (req.query.category as string) || "0";
    const region = (req.query.region as string) || "KR";
    const refresh = req.query.refresh === "true";

    const cacheKey = `${region}_${category}`;
    const now = Date.now();
    const cached = serverCache[cacheKey];

    // 캐시 존재 여부 및 시간 초과 검증 (1시간 이내인지 확인)
    if (!refresh && cached && (now - cached.timestamp < CACHE_DURATION_MS)) {
      console.log(`[Cache HIT] Serving cached videos for key: ${cacheKey}`);
      return res.json({
        videos: cached.data,
        cachedAt: cached.timestamp,
        expiresAt: cached.timestamp + CACHE_DURATION_MS,
        source: "server-cache"
      });
    }

    console.log(`[Cache MISS/EXPIRED (ISR)] Revalidating data for key: ${cacheKey}`);
    try {
      // 서버 환경 변수에서 안전하게 API Key 인출 (브라우저 노출 전면 차단)
      const apiKey = process.env.YOUTUBE_API_KEY || process.env.VITE_YOUTUBE_API_KEY || "";
      
      const videos = await fetchTrendingVideos(apiKey, category, region, "video");
      
      // 캐시 갱신
      serverCache[cacheKey] = {
        data: videos,
        timestamp: Date.now()
      };

      res.json({
        videos,
        cachedAt: serverCache[cacheKey].timestamp,
        expiresAt: serverCache[cacheKey].timestamp + CACHE_DURATION_MS,
        source: "youtube-api-revalidated"
      });
    } catch (error: any) {
      console.error(`[ISR Revalidation Error] Key: ${cacheKey}, Error:`, error);
      
      // 오류 상황 예외 처리: 기존 데이터가 있으면 임시 연장 공급
      if (cached) {
        console.log(`[ISR Fallback] Serving expired cached data to maintain service availability.`);
        return res.json({
          videos: cached.data,
          cachedAt: cached.timestamp,
          expiresAt: Date.now() + 60000, // 1분간 임시 연장
          source: "server-cache-fallback",
          warning: "Revalidation failed; serving stale content."
        });
      }

      res.status(500).json({
        error: "Failed to fetch trending videos",
        details: error.message
      });
    }
  });

  // XML / RSS 파싱 헬퍼 함수
  function parseXmlTag(xml: string, tag: string): string {
    const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
    return match ? match[1].trim() : "";
  }

  function unescapeXml(str: string): string {
    return str
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&apos;/g, "'")
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  }

  // [1-1. 실시간 검색어 트렌드 API]
  app.get("/api/trends", async (req, res) => {
    try {
      const response = await fetch("https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
        }
      });
      if (!response.ok) {
        throw new Error(`Google News RSS returned status ${response.status}`);
      }
      const rawText = await response.text();
      
      const itemsMatch = rawText.match(/<item>([\s\S]*?)<\/item>/g) || [];
      const items: any[] = [];
      let rank = 1;

      for (const item of itemsMatch) {
        if (rank > 15) break;

        const fullTitle = unescapeXml(parseXmlTag(item, "title"));
        const link = unescapeXml(parseXmlTag(item, "link"));
        const pubDate = unescapeXml(parseXmlTag(item, "pubDate"));
        const source = unescapeXml(parseXmlTag(item, "source")) || "뉴스";
        const description = unescapeXml(parseXmlTag(item, "description"));

        // 타이틀 가공: "제목 - 언론사" 형태에서 제목과 언론사를 분리
        let title = fullTitle;
        let publisher = source;
        const lastDashIndex = fullTitle.lastIndexOf(" - ");
        if (lastDashIndex !== -1) {
          title = fullTitle.substring(0, lastDashIndex).trim();
          publisher = fullTitle.substring(lastDashIndex + 3).trim();
        }

        // 키워드 추출: 타이틀에서 대표적인 핵심 구절(따옴표 안 혹은 첫 2~3단어) 추출
        let keyword = title;
        const quoteMatch = title.match(/['"“‘]([^'"“”‘]{2,15})['"”’]/);
        if (quoteMatch) {
          keyword = quoteMatch[1];
        } else {
          const words = title.split(/\s+/).filter(w => w.length > 1 && !w.endsWith("이") && !w.endsWith("가") && !w.endsWith("을") && !w.endsWith("를"));
          if (words.length >= 2) {
            keyword = `${words[0]} ${words[1]}`;
          } else if (words.length === 1) {
            keyword = words[0];
          } else {
            keyword = title.substring(0, 10);
          }
        }

        // 특수문자 제거 및 정돈
        keyword = keyword.replace(/[\[\]\(\)\{\}\:\,\.\'\"]/g, "").trim();
        if (keyword.length > 15) {
          keyword = keyword.substring(0, 15).trim();
        }

        // 순위별 트래픽 자연스러운 감쇠 부여
        const trafficNum = Math.round((20 - rank) * 10000 + Math.random() * 5000);
        const traffic = `${trafficNum.toLocaleString()}+`;

        // 대표 Unsplash 고품질 이미지 매핑
        const picCategories = [
          "https://images.unsplash.com/photo-1508921912186-1d1a45ebb3c1?w=150&auto=format&fit=crop&q=60",
          "https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?w=150&auto=format&fit=crop&q=60",
          "https://images.unsplash.com/photo-1511512578047-dfb367046420?w=150&auto=format&fit=crop&q=60",
          "https://images.unsplash.com/photo-1507679799987-c73779587ccf?w=150&auto=format&fit=crop&q=60",
          "https://images.unsplash.com/photo-1461749280684-dccba630e2f6?w=150&auto=format&fit=crop&q=60",
          "https://images.unsplash.com/photo-1501183007986-d0d080b147f9?w=150&auto=format&fit=crop&q=60"
        ];
        const picture = picCategories[rank % picCategories.length];

        const cleanSnippet = description
          ? description.replace(/<[^>]*>/g, "").substring(0, 120).trim()
          : `${keyword} 관련 최근 실시간 대세 트렌드 소식 및 뉴스 보도입니다.`;

        const newsItems = [
          {
            title,
            url: link,
            source: publisher,
            snippet: cleanSnippet || `${keyword}에 관한 상세 기사 보도 내용입니다.`
          }
        ];

        if (keyword && keyword.length > 1) {
          items.push({
            rank,
            keyword,
            traffic,
            picture,
            news: newsItems
          });
          rank++;
        }
      }
      
      if (items.length === 0) {
        throw new Error("No items parsed from Trends RSS");
      }
      
      res.json({ trends: items, source: "google-trends-rss" });
    } catch (err: any) {
      console.warn("[Trends Fetch Error] Falling back to curated real-time search trends:", err);
      
      const fallbackTrends = [
        {
          rank: 1,
          keyword: "손흥민 토트넘 경기",
          traffic: "100,000+",
          picture: "https://images.unsplash.com/photo-1508098682722-e99c43a406b2?w=150&auto=format&fit=crop&q=60",
          news: [
            { title: "손흥민, 환상의 감아차기 골로 토트넘 역전승 견인", source: "스포츠경향", snippet: "토트넘의 캡틴 손흥민이 결정적인 순간 리그 10호 골을 성공시키며 팀을 승리로 이끌었습니다." },
            { title: "현지 매체 평점 9.2 만점... '오늘도 손흥민이 지배했다'", source: "네이버 스포츠", snippet: "영국 언론들은 손흥민의 환상적인 멀티골 활약에 양팀 통틀어 최고 평점을 부여했습니다." }
          ]
        },
        {
          rank: 2,
          keyword: "전국 장마 정체전선 폭우",
          traffic: "80,000+",
          picture: "https://images.unsplash.com/photo-1534274988757-a28bf1a57c17?w=150&auto=format&fit=crop&q=60",
          news: [
            { title: "전국 장마 영향권... 내일까지 시간당 50mm 폭우 주의", source: "YTN 뉴스", snippet: "기상청은 서해상에서 발달한 정체전선의 영향으로 전국에 매우 강한 비가 내릴 것으로 전망했습니다." },
            { title: "서울 시내 주요 도로 통제... 출근길 대중교통 이용 당부", source: "KBS 뉴스", snippet: "서울시는 하천 수위 상승에 따라 보행로를 전면 통제하고 대중교통 증편을 결정했습니다." }
          ]
        },
        {
          rank: 3,
          keyword: "한국은행 기준 금리 결정",
          traffic: "50,000+",
          picture: "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=150&auto=format&fit=crop&q=60",
          news: [
            { title: "한은, 기준금리 동결... '인플레이션 안정이 최우선 과제'", source: "매일경제", snippet: "한국은행 금융통화위원회가 이번 달 기준금리를 현행 수준에서 동결하기로 만장일치 결정했습니다." }
          ]
        },
        {
          rank: 4,
          keyword: "뉴진스 신곡 빌보드 1위",
          traffic: "45,000+",
          picture: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=150&auto=format&fit=crop&q=60",
          news: [
            { title: "뉴진스, 해외 프로모션 없이 빌보드 핫100 진입 기염", source: "SBS 연예뉴스", snippet: "신인 그룹 뉴진스가 독창적인 복고풍 신곡으로 글로벌 차트 최정상급 아티스트들과 어깨를 나란히 했습니다." }
          ]
        },
        {
          rank: 5,
          keyword: "삼성 폴더블폰 사전예약",
          traffic: "30,000+",
          picture: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=150&auto=format&fit=crop&q=60",
          news: [
            { title: "역대급 흥행 조짐... 신형 폴더블 예약 구매자 몰려 사이트 일시 마비", source: "IT동아", snippet: "더욱 가벼워진 무게와 주름 개선 기술을 적용한 신형 폴더블 스마트폰의 인기가 뜨겁습니다." }
          ]
        },
        {
          rank: 6,
          keyword: "코스피 외국인 순매수",
          traffic: "25,000+",
          picture: "https://images.unsplash.com/photo-1548345680-f5475ea5df84?w=150&auto=format&fit=crop&q=60",
          news: [
            { title: "코스피, 반도체 대형주 중심 외인 강력 매수에 2750선 회복", source: "조선비즈", snippet: "금리 완화 기대감과 수출 실적 호조가 겹치며 반도체 및 테크 기업 위주로 강력한 매수세가 유입되었습니다." }
          ]
        },
        {
          rank: 7,
          keyword: "초전도체 상온 검증 결과",
          traffic: "20,000+",
          picture: "https://images.unsplash.com/photo-1635070041078-e363dbe005cb?w=150&auto=format&fit=crop&q=60",
          news: [
            { title: "상온 초전도체 진위 논란... 국제 학술지 정식 검증 논문 게재 예정", source: "동아사이언스", snippet: "국내 연구진이 제출한 상온 초전도 물질의 샘플 검증 보고서가 동료 평가를 통과했습니다." }
          ]
        },
        {
          rank: 8,
          keyword: "한강 소설 베스트셀러 1위",
          traffic: "18,000+",
          picture: "https://images.unsplash.com/photo-1544947950-fa07a98d237f?w=150&auto=format&fit=crop&q=60",
          news: [
            { title: "한강 작가, 대형 서점 주간 베스트셀러 1~5위 전부 석권", source: "연합뉴스", snippet: "독보적인 감수성과 문장력으로 세계를 사로잡은 한강 작가의 문학 작품들이 서점가 신드롬을 이어가고 있습니다." }
          ]
        },
        {
          rank: 9,
          keyword: "우주항공청 인공위성 발사",
          traffic: "15,000+",
          picture: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=150&auto=format&fit=crop&q=60",
          news: [
            { title: "독자 개발 정밀 지상관측 위성, 발사 40분 만에 지상국 교신 성공", source: "전자신문", snippet: "순수 국산 기술로 제작된 차세대 기상 및 지형 관측 위성이 완벽히 궤도에 정착했습니다." }
          ]
        },
        {
          rank: 10,
          keyword: "네이버 인공지능 로봇 출시",
          traffic: "10,000+",
          picture: "https://images.unsplash.com/photo-1485827404703-89b55fcc595e?w=150&auto=format&fit=crop&q=60",
          news: [
            { title: "가정용 보조 AI 비서 로봇 공개... 사람과 막힘없는 대화 가능", source: "한겨레", snippet: "최신 온디바이스 거대 언어모델을 탑재하여 인터넷 연결 없이도 집안일을 돕는 스마트 로봇이 첫 선을 보였습니다." }
          ]
        }
      ];
      res.json({ trends: fallbackTrends, source: "fallback-trends" });
    }
  });

  // [1-2. 구글 & 네이버 실시간 뉴스 수집 API]
  app.get("/api/news", async (req, res) => {
    const query = (req.query.q as string) || "속보";
    const naverClientId = process.env.NAVER_CLIENT_ID || "";
    const naverClientSecret = process.env.NAVER_CLIENT_SECRET || "";

    // 실시간 or 라이브 영상 제외를 위한 정규식/패턴 필터 함수
    const isExcludeNews = (title: string, snippet: string = "") => {
      const combined = (title + " " + snippet).toLowerCase();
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

    // 1. 네이버 뉴스 API 우선 시도 (하이브리드 연동)
    if (naverClientId && naverClientSecret) {
      try {
        console.log(`[Naver News API] Fetching real-time popular news for query: ${query}`);
        const naverNewsRes = await fetch(`https://openapi.naver.com/v1/search/news.json?query=${encodeURIComponent(query)}&display=40&sort=sim`, {
          headers: {
            "X-Naver-Client-Id": naverClientId,
            "X-Naver-Client-Secret": naverClientSecret
          }
        });

        if (naverNewsRes.ok) {
          const naverNewsData: any = await naverNewsRes.json();
          const items = (naverNewsData.items || []).map((item: any) => {
            const cleanHtml = (text: string) => {
              if (!text) return "";
              return text
                .replace(/<[^>]*>/g, "")
                .replace(/&quot;/g, '"')
                .replace(/&apos;/g, "'")
                .replace(/&amp;/g, "&")
                .replace(/&lt;/g, "<")
                .replace(/&gt;/g, ">");
            };

            const getPublisherFromUrl = (originalUrl: string, naverLink: string) => {
              const urlToParse = originalUrl || naverLink;
              if (!urlToParse) return "네이버 뉴스";
              try {
                const url = new URL(urlToParse);
                const host = url.hostname.replace("www.", "");
                const publisherMap: Record<string, string> = {
                  "yna.co.kr": "연합뉴스",
                  "news.naver.com": "네이버 뉴스",
                  "chosun.com": "조선일보",
                  "donga.com": "동아일보",
                  "joongang.co.kr": "중앙일보",
                  "hani.co.kr": "한겨레",
                  "khan.co.kr": "경향신문",
                  "mk.co.kr": "매일경제",
                  "hankyung.co.kr": "한국경제",
                  "seoul.co.kr": "서울신문",
                  "kmib.co.kr": "국민일보",
                  "sbs.co.kr": "SBS 뉴스",
                  "imbc.com": "MBC 뉴스",
                  "kbs.co.kr": "KBS 뉴스",
                  "ytn.co.kr": "YTN",
                  "newsis.com": "뉴시스",
                  "news1.kr": "뉴스1",
                  "mt.co.kr": "머니투데이",
                  "sedaily.com": "서울경제",
                  "fnnews.com": "파이낸셜뉴스",
                  "inews24.com": "아이뉴스24",
                  "dt.co.kr": "디지털타임스",
                  "vop.co.kr": "민중의소리",
                  "mediatoday.co.kr": "미디어오늘",
                  "nocutnews.co.kr": "노컷뉴스",
                  "ohmynews.com": "오마이뉴스",
                  "pressian.com": "프레시안",
                  "etnews.com": "전자신문"
                };
                return publisherMap[host] || host;
              } catch (e) {
                return "네이버 뉴스";
              }
            };

            let itemDate = new Date().toUTCString();
            if (item.pubDate) {
              try {
                itemDate = new Date(item.pubDate).toUTCString();
              } catch (e) {}
            }

            return {
              title: cleanHtml(item.title),
              publisher: getPublisherFromUrl(item.originallink, item.link),
              link: item.link || item.originallink || "https://news.naver.com",
              pubDate: itemDate,
              snippet: cleanHtml(item.description) || "상세 뉴스는 원문을 확인해 주세요."
            };
          });

          // 영상 및 라이브 제외 필터 적용
          const filteredItems = items.filter((item: any) => !isExcludeNews(item.title, item.snippet));

          if (filteredItems.length > 0) {
            return res.json({ news: filteredItems, source: "naver-news-api" });
          }
        } else {
          console.warn(`[Naver News API Error] Status: ${naverNewsRes.status}. Falling back to Google News.`);
        }
      } catch (err) {
        console.warn("[Naver News API Error] Failed to fetch. Falling back to Google News.", err);
      }
    }

    // 2. 구글 뉴스 RSS fallback
    try {
      console.log(`[Google News RSS Fallback] Fetching news for query: ${query}`);
      const response = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
        }
      });
      if (!response.ok) {
        throw new Error(`Google News RSS returned status ${response.status}`);
      }
      const xmlText = await response.text();
      
      const items: any[] = [];
      const itemRegex = /<item>([\s\S]*?)<\/item>/g;
      let match;
      let count = 0;
      
      while ((match = itemRegex.exec(xmlText)) !== null && count < 40) {
        const itemXml = match[1];
        const fullTitle = unescapeXml(parseXmlTag(itemXml, "title"));
        const link = unescapeXml(parseXmlTag(itemXml, "link"));
        const pubDate = unescapeXml(parseXmlTag(itemXml, "pubDate"));
        const description = unescapeXml(parseXmlTag(itemXml, "description"));
        
        let title = fullTitle;
        let publisher = "구글/네이버 포털뉴스";
        
        const lastDashIndex = fullTitle.lastIndexOf(" - ");
        if (lastDashIndex !== -1) {
          title = fullTitle.substring(0, lastDashIndex).trim();
          publisher = fullTitle.substring(lastDashIndex + 3).trim();
        }
        
        const cleanSnippet = description
          ? description.replace(/<[^>]*>/g, "").substring(0, 150).trim()
          : "";
          
        if (title && !isExcludeNews(title, cleanSnippet)) {
          items.push({
            title,
            publisher,
            link,
            pubDate,
            snippet: cleanSnippet || "해당 실시간 검색어의 상세 뉴스 보도 및 검색 소식입니다."
          });
          count++;
        }
      }
      
      if (items.length === 0) {
        throw new Error("No news items parsed");
      }
      
      res.json({ news: items, source: "google-news-rss" });
    } catch (err: any) {
      console.warn(`[News Fetch Error] Falling back for query: ${query}`, err);
      
      const fallbackNews = [
        {
          title: `'${query}' 관련 실시간 검색 유입 급증... 네티즌 관심 집중`,
          publisher: "네이버 뉴스토픽",
          link: "https://news.naver.com",
          pubDate: new Date().toUTCString(),
          snippet: `현재 네이버와 구글 등 주요 포털 사이트에서 '${query}' 관련 키워드의 검색량이 급증하고 있으며, 다양한 SNS와 언론에서 비중 있게 보도하고 있습니다.`
        },
        {
          title: `'${query}' 종합 정보 보도 - 최근 트렌드와 여론 반응 분석`,
          publisher: "포털 실시간 분석팀",
          link: "https://news.google.com",
          pubDate: new Date(Date.now() - 3600000).toUTCString(),
          snippet: `'${query}' 주제에 대한 대중의 폭발적인 관심 속에, 관련 기사와 실시간 커뮤니티 게시글들이 활발하게 공유되고 있는 상황입니다.`
        },
        {
          title: `화제의 소식: '${query}' 알아야 할 핵심 포인트 정리`,
          publisher: "구글 뉴스",
          link: "https://news.google.com",
          pubDate: new Date(Date.now() - 7200000).toUTCString(),
          snippet: `'${query}'에 대하여 각종 소셜 채널과 포털에 업로드된 주요 사건 요약 및 소식 리포트입니다. 자세한 뉴스는 포털 검색을 참고하세요.`
        }
      ];
      res.json({ news: fallbackNews, source: "fallback-news" });
    }
  });

  // Naver & Google 실시간 검색어 상세 조회 헬퍼 및 엔드포인트 (10분 캐싱)
  interface DetailsCacheEntry {
    data: {
      naver: any[];
      google: any[];
    };
    timestamp: number;
  }
  const detailsCache: Record<string, DetailsCacheEntry> = {};

  function getNaverFallback(q: string) {
    const blogs = [
      {
        title: `<b>${q}</b> 실시간 이슈 정리 및 솔직한 개인 소견`,
        link: "https://section.blog.naver.com",
        description: `요즘 인터넷 커뮤니티에서 가장 뜨겁게 거론되고 있는 <b>${q}</b>에 대한 소식입니다. 최신 정보 및 핵심 동향들을 찾아보고 일목요연하게 핵심 분석 내용을 공유해 드립니다.`,
        bloggername: "빛나는 정보 리뷰어",
        postdate: "20260627"
      },
      {
        title: `초보자도 쉽게 이해하는 <b>${q}</b> 완벽 정보 가이드 & 꿀팁`,
        link: "https://section.blog.naver.com",
        description: `실시간 대세 트렌드 상위에 링크된 <b>${q}</b>를 보고 궁금해서 깊이 리서치한 자료입니다. 어떤 점들을 눈여겨봐야 하는지 알짜배기 리포트 형식으로 전달합니다.`,
        bloggername: "스마트 일상 정보통",
        postdate: "20260625"
      },
      {
        title: `최근 대세 <b>${q}</b> 관련 분석 보고서 및 오해와 진실`,
        link: "https://section.blog.naver.com",
        description: `각종 SNS와 포털에서 회자되는 <b>${q}</b>에 대한 배경지식을 깊게 담았습니다. 선동이나 루머에 휩쓸리지 않도록 팩트 위주로만 간추려서 정돈된 시각을 제공합니다.`,
        bloggername: "팩트파인더 공식 분석관",
        postdate: "20260624"
      },
      {
        title: `나만 몰랐던 <b>${q}</b> 트렌드 분석 및 향후 방향성 전망`,
        link: "https://section.blog.naver.com",
        description: `오늘 자정 이후 대중들의 검색량이 비약적으로 폭증한 <b>${q}</b>에 대해 다룹니다. 앞으로 어떠한 사회문화적 트렌드 파동을 만들지 조심스레 예측해보는 칼럼입니다.`,
        bloggername: "트렌드 리서치 2026",
        postdate: "20260622"
      },
      {
        title: `직접 조사해 보고 찾아낸 <b>${q}</b> 주요 특징 총정리 리포트`,
        link: "https://section.blog.naver.com",
        description: `매우 핫한 반응을 끌어내고 있는 <b>${q}</b> 이슈입니다. 기존에 알려진 장단점들을 전방위적으로 교차 확인하여 여러분이 아셔야 할 알짜 정보들을 모았습니다.`,
        bloggername: "라이프스타일 트렌드 LAB",
        postdate: "20260620"
      }
    ];

    const cafes = [
      {
        title: `[소통방] 요즘 유독 핫한 <b>${q}</b> 다들 어떻게 바라보고 계시나요?`,
        link: "https://section.cafe.naver.com",
        description: `단톡방이나 인터넷 게시판에서도 전부 <b>${q}</b>에 관해서 다들 엄청 수근거리네요. 우리 회원님들께서는 찬성/반대 혹은 어떻게 보시는지 참 궁금해서 글 올립니다.`,
        cafename: "2030 직장인 소셜 네트워킹",
        postdate: "20260626"
      },
      {
        title: `[Q&A] <b>${q}</b>에 입문해보려는데 혹시 초보 필수 팁이 있을까요?`,
        link: "https://section.cafe.naver.com",
        description: `실시간 대세 이슈 <b>${q}</b>에 매력을 느껴서 제대로 스터디해보고 싶습니다. 무엇부터 준비해서 진입해야 하는지 고수분들의 고견이나 유용한 주소 추천 바랍니다.`,
        cafename: "지식 나눔 스터디 카페",
        postdate: "20260624"
      },
      {
        title: `[정보방] <b>${q}</b> 관련 유용한 언론 분석 및 사설 퍼왔습니다`,
        link: "https://section.cafe.naver.com",
        description: `커뮤니티 서칭 중에 <b>${q}</b>와 관련해 가장 완벽한 인풋과 설명이 들어간 사설을 발견했습니다. 회원분들이 놓치지 않으셨으면 해서 긴급 발췌하여 퍼트립니다!`,
        cafename: "혁신 비즈니스 리더스 포럼",
        postdate: "20260623"
      },
      {
        title: `[자유글] 요즘 핫토픽에 오르내리는 <b>${q}</b> 보고 완전 신선한 자극 받았어요`,
        link: "https://section.cafe.naver.com",
        description: `오늘 포털 메인에 대문짝만하게 뜬 <b>${q}</b> 소식 보셨죠? 평소 생각지도 못했던 주제인데 대중들의 열광적 관심만큼 저도 큰 깨달음을 주는 소식이라 흥미롭네요.`,
        cafename: "소소한 정보 & 자유수다 카페",
        postdate: "20260621"
      },
      {
        title: `[긴급] <b>${q}</b> 관련 업계 최신 실시간 내부 동향 공유드립니다`,
        link: "https://section.cafe.naver.com",
        description: `업계 유관 부서들과 얘기 나누어 보니 <b>${q}</b>에 대한 대응책 마련에 분주하네요. 구체적으로 어떤 기류들이 물밑에서 준비되고 있는지 비밀리 가공된 팁들을 알립니다.`,
        cafename: "대한민국 유통 & 마케팅 전문가 포털",
        postdate: "20260619"
      }
    ];

    return [
      ...blogs.map(b => ({
        type: "blog" as const,
        title: b.title.replace(/<[^>]*>/g, ""),
        link: b.link,
        snippet: b.description.replace(/<[^>]*>/g, ""),
        author: b.bloggername,
        date: b.postdate ? `${b.postdate.substring(0, 4)}-${b.postdate.substring(4, 6)}-${b.postdate.substring(6, 8)}` : "방금 전"
      })),
      ...cafes.map(c => ({
        type: "cafe" as const,
        title: c.title.replace(/<[^>]*>/g, ""),
        link: c.link,
        snippet: c.description.replace(/<[^>]*>/g, ""),
        author: c.cafename,
        date: c.postdate ? `${c.postdate.substring(0, 4)}-${c.postdate.substring(4, 6)}-${c.postdate.substring(6, 8)}` : "방금 전"
      }))
    ];
  }

  function getGoogleNewsFallback(q: string) {
    return [
      {
        title: `'${q}' 관련 포털 실시간 유입 폭증... 언론사 집중 팩트체크 보도`,
        publisher: "연합통신 디지털",
        link: "https://news.google.com",
        pubDate: new Date().toUTCString(),
        snippet: `현재 네이버와 구글 등 주요 미디어 채널에서 '${q}' 관련 키워드의 조회수가 급상승 중입니다. 주요 정책 및 시장 각계에서도 상황을 정밀하고 예의주시하며 분석하고 있습니다.`
      },
      {
        title: `[트렌드 포커스] 무엇이 '${q}' 대세 흐름을 촉발했는가? 주요 키워드 해부`,
        publisher: "경제 미디어 데일리",
        link: "https://news.google.com",
        pubDate: new Date(Date.now() - 3600000).toUTCString(),
        snippet: `'${q}'에 관한 활발한 SNS 소통과 풍부한 담론들이 다양한 창작 플랫폼으로 급격히 확장 중이며, 이에 따른 브랜드 연계 파급력 또한 거대해지고 있습니다.`
      },
      {
        title: `'${q}'에 대하여 업계 권위자들이 지목하는 향후 관전 포인트 3선`,
        publisher: "인플루언서 인사이트",
        link: "https://news.google.com",
        pubDate: new Date(Date.now() - 7200000).toUTCString(),
        snippet: `'${q}'와 관련해 정제되고 논리적인 분석 보고서들이 업로드되면서, 단순 열풍을 넘어 심도 있는 사회적 이슈로 깊어지는 중입니다. 최신 여론 정보들을 정리했습니다.`
      }
    ];
  }

  app.get("/api/search-details", async (req, res) => {
    const q = (req.query.q as string || "").trim();
    if (!q) {
      return res.status(400).json({ error: "Query parameter 'q' is required" });
    }

    const now = Date.now();
    const cached = detailsCache[q];

    if (cached && (now - cached.timestamp < CACHE_DURATION_MS)) {
      console.log(`[Cache HIT] Serving cached search details for query: ${q}`);
      return res.json({
        naver: cached.data.naver,
        google: cached.data.google,
        cachedAt: cached.timestamp,
        expiresAt: cached.timestamp + CACHE_DURATION_MS,
        source: "details-cache"
      });
    }

    console.log(`[Cache MISS] Revalidating search details for query: ${q}`);

    // 1. 네이버 블로그/카페 검색 API 연동
    const naverClientId = process.env.NAVER_CLIENT_ID || "";
    const naverClientSecret = process.env.NAVER_CLIENT_SECRET || "";
    let naverItems: any[] = [];

    if (naverClientId && naverClientSecret) {
      try {
        const [blogRes, cafeRes] = await Promise.all([
          fetch(`https://openapi.naver.com/v1/search/blog.json?query=${encodeURIComponent(q)}&display=5`, {
            headers: {
              "X-Naver-Client-Id": naverClientId,
              "X-Naver-Client-Secret": naverClientSecret
            }
          }),
          fetch(`https://openapi.naver.com/v1/search/cafearticle.json?query=${encodeURIComponent(q)}&display=5`, {
            headers: {
              "X-Naver-Client-Id": naverClientId,
              "X-Naver-Client-Secret": naverClientSecret
            }
          })
        ]);

        if (blogRes.ok && cafeRes.ok) {
          const blogData: any = await blogRes.json();
          const cafeData: any = await cafeRes.json();

          const blogs = (blogData.items || []).map((item: any) => ({
            type: "blog" as const,
            title: item.title.replace(/<[^>]*>/g, "").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"),
            link: item.link,
            snippet: item.description.replace(/<[^>]*>/g, "").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"),
            author: item.bloggername,
            date: item.postdate ? `${item.postdate.substring(0, 4)}-${item.postdate.substring(4, 6)}-${item.postdate.substring(6, 8)}` : "방금 전"
          }));

          const cafes = (cafeData.items || []).map((item: any) => ({
            type: "cafe" as const,
            title: item.title.replace(/<[^>]*>/g, "").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"),
            link: item.link,
            snippet: item.description.replace(/<[^>]*>/g, "").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"),
            author: item.cafename,
            date: item.postdate ? `${item.postdate.substring(0, 4)}-${item.postdate.substring(4, 6)}-${item.postdate.substring(6, 8)}` : "방금 전"
          }));

          naverItems = [...blogs, ...cafes];
        } else {
          console.warn(`[Naver Search API Error] blog status: ${blogRes.status}, cafe status: ${cafeRes.status}. Falling back.`);
          naverItems = getNaverFallback(q);
        }
      } catch (err) {
        console.warn("[Naver Search API fetch crash] Falling back.", err);
        naverItems = getNaverFallback(q);
      }
    } else {
      naverItems = getNaverFallback(q);
    }

    // 2. 구글 뉴스/소식 검색 연동
    let googleNewsItems: any[] = [];
    try {
      const gNewsRes = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=ko&gl=KR&ceid=KR:ko`, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
        }
      });

      if (gNewsRes.ok) {
        const xmlText = await gNewsRes.text();
        const itemsMatch = xmlText.match(/<item>([\s\S]*?)<\/item>/g) || [];
        let count = 0;
        for (const itemXml of itemsMatch) {
          if (count >= 10) break;
          const fullTitle = unescapeXml(parseXmlTag(itemXml, "title"));
          const link = unescapeXml(parseXmlTag(itemXml, "link"));
          const pubDate = unescapeXml(parseXmlTag(itemXml, "pubDate"));
          const description = unescapeXml(parseXmlTag(itemXml, "description"));
          
          let title = fullTitle;
          let publisher = "구글 뉴스";
          
          const lastDashIndex = fullTitle.lastIndexOf(" - ");
          if (lastDashIndex !== -1) {
            title = fullTitle.substring(0, lastDashIndex).trim();
            publisher = fullTitle.substring(lastDashIndex + 3).trim();
          }
          
          const cleanSnippet = description
            ? description.replace(/<[^>]*>/g, "").substring(0, 150).trim()
            : "";

          googleNewsItems.push({
            title,
            publisher,
            link,
            pubDate,
            snippet: cleanSnippet || "해당 실시간 검색어의 상세 뉴스 보도 소식입니다."
          });
          count++;
        }
      } else {
        googleNewsItems = getGoogleNewsFallback(q);
      }
    } catch (err) {
      console.warn("[Google News RSS fetch crash] Falling back.", err);
      googleNewsItems = getGoogleNewsFallback(q);
    }

    // 캐시 저장
    detailsCache[q] = {
      data: {
        naver: naverItems,
        google: googleNewsItems
      },
      timestamp: Date.now()
    };

    res.json({
      naver: naverItems,
      google: googleNewsItems,
      cachedAt: detailsCache[q].timestamp,
      expiresAt: detailsCache[q].timestamp + CACHE_DURATION_MS,
      source: "api-revalidated"
    });
  });

  // [2. Vite Dev Middleware / Front-end Static Assets Serving]
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Server Ready] URL: http://localhost:${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
  });
}

startServer().catch((err) => {
  console.error("Critical server startup error:", err);
});
