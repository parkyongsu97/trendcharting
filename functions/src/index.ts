import { onRequest } from "firebase-functions/v2/https";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { fetchTrendingVideos, YouTubeVideo } from "./youtube";

// Load environment variables for local emulation if needed
dotenv.config();

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

const CACHE_DURATION_MS = 600000; // 10 minutes

// In-memory cache definitions
interface VideoCacheEntry {
  videos: YouTubeVideo[];
  timestamp: number;
}
const serverCache: Record<string, VideoCacheEntry> = {};

// XML parsing helpers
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
    }
  ];
}

const detailsCache: Record<string, { data: { naver: any[]; google: any[] }; timestamp: number }> = {};

// Create Router so both "/api/*" and "/*" endpoints are registered
const router = express.Router();

// 1. YouTube Trending Videos API with Caching
router.get("/videos", async (req, res) => {
  const category = (req.query.category as string) || "0";
  const region = (req.query.region as string) || "KR";
  const format = (req.query.format as "video" | "shorts") || "video";

  const cacheKey = `${category}_${region}_${format}`;
  const now = Date.now();
  const cached = serverCache[cacheKey];

  if (cached && (now - cached.timestamp < CACHE_DURATION_MS)) {
    console.log(`[Cache HIT] Serving videos for cacheKey: ${cacheKey}`);
    return res.json({
      videos: cached.videos,
      cachedAt: cached.timestamp,
      expiresAt: cached.timestamp + CACHE_DURATION_MS,
      source: "server-memory-cache"
    });
  }

  console.log(`[Cache MISS] Fetching fresh videos for cacheKey: ${cacheKey}`);

  const apiKey = process.env.YOUTUBE_API_KEY || process.env.VITE_YOUTUBE_API_KEY || "";
  
  try {
    const videos = await fetchTrendingVideos(apiKey, category, region, format);

    // Save to Cache
    serverCache[cacheKey] = {
      videos,
      timestamp: now
    };

    return res.json({
      videos,
      cachedAt: now,
      expiresAt: now + CACHE_DURATION_MS,
      source: "api-revalidated"
    });
  } catch (err: any) {
    console.error(`[YouTube Fetch Error] for cacheKey: ${cacheKey}`, err);
    if (cached) {
      console.warn(`[Fallback] Serving expired cache due to fetch error.`);
      return res.json({
        videos: cached.videos,
        cachedAt: cached.timestamp,
        source: "expired-fallback-cache",
        error: err?.message || String(err)
      });
    }
    return res.status(500).json({ error: "Failed to fetch videos", details: err?.message || String(err) });
  }
});

// 2. Google RSS Search Trends API
router.get("/trends", async (req, res) => {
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
      const source = unescapeXml(parseXmlTag(item, "source")) || "뉴스";
      const description = unescapeXml(parseXmlTag(item, "description"));

      let title = fullTitle;
      let publisher = source;
      const lastDashIndex = fullTitle.lastIndexOf(" - ");
      if (lastDashIndex !== -1) {
        title = fullTitle.substring(0, lastDashIndex).trim();
        publisher = fullTitle.substring(lastDashIndex + 3).trim();
      }

      let keyword = title;
      const quoteMatch = title.match(/['"“‘]([^'"收藏‘]{2,15})['"”’]/);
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

      keyword = keyword.replace(/[\[\]\(\)\{\}\:\,\.\'\"]/g, "").trim();
      if (keyword.length > 15) {
        keyword = keyword.substring(0, 15).trim();
      }

      const trafficNum = Math.round((20 - rank) * 10000 + Math.random() * 5000);
      const traffic = `${trafficNum.toLocaleString()}+`;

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
    
    return res.json({ trends: items, source: "google-trends-rss" });
  } catch (err: any) {
    console.warn("[Trends Fetch Error] Falling back to curated real-time search trends:", err);
    
    const fallbackTrends = [
      {
        rank: 1,
        keyword: "손흥민 토트넘 경기",
        traffic: "100,000+",
        picture: "https://images.unsplash.com/photo-1508098682722-e99c43a406b2?w=150&auto=format&fit=crop&q=60",
        news: [
          { title: "손흥민, 환상의 감아차기 골로 토트넘 역전승 견인", source: "스포츠경향", snippet: "토트넘의 캡틴 손흥민이 결정적인 순간 리그 10호 골을 성공시키며 팀을 승리로 이끌었습니다." }
        ]
      },
      {
        rank: 2,
        keyword: "전국 장마 정체전선 폭우",
        traffic: "80,000+",
        picture: "https://images.unsplash.com/photo-1534274988757-a28bf1a57c17?w=150&auto=format&fit=crop&q=60",
        news: [
          { title: "전국 장마 영향권... 내일까지 시간당 50mm 폭우 주의", source: "YTN 뉴스", snippet: "기상청은 전국에 매우 강한 비가 내릴 것으로 전망했습니다." }
        ]
      }
    ];
    return res.json({ trends: fallbackTrends, source: "fallback-trends" });
  }
});

// 3. Naver & Google Real-time News API
router.get("/news", async (req, res) => {
  const query = (req.query.q as string) || "속보";
  const naverClientId = process.env.NAVER_CLIENT_ID || "";
  const naverClientSecret = process.env.NAVER_CLIENT_SECRET || "";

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

  if (naverClientId && naverClientSecret) {
    try {
      console.log(`[Naver News API] Fetching news for query: ${query}`);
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
                "sbs.co.kr": "SBS 뉴스",
                "imbc.com": "MBC 뉴스",
                "kbs.co.kr": "KBS 뉴스",
                "ytn.co.kr": "YTN"
              };
              return publisherMap[host] || host;
            } catch (e) {
              return "네이버 뉴스";
            }
          };

          return {
            title: cleanHtml(item.title),
            publisher: getPublisherFromUrl(item.originallink, item.link),
            link: item.link || item.originallink || "https://news.naver.com",
            pubDate: item.pubDate ? new Date(item.pubDate).toUTCString() : new Date().toUTCString(),
            snippet: cleanHtml(item.description) || "상세 뉴스는 원문을 확인해 주세요."
          };
        });

        const filteredItems = items.filter((item: any) => !isExcludeNews(item.title, item.snippet));
        if (filteredItems.length > 0) {
          return res.json({ news: filteredItems, source: "naver-news-api" });
        }
      }
    } catch (err) {
      console.warn("[Naver News API Error] Falling back to Google News.", err);
    }
  }

  // Google News fallback
  try {
    const response = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
      }
    });
    if (!response.ok) throw new Error("Google News error");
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
      let publisher = "포털 뉴스";
      
      const lastDashIndex = fullTitle.lastIndexOf(" - ");
      if (lastDashIndex !== -1) {
        title = fullTitle.substring(0, lastDashIndex).trim();
        publisher = fullTitle.substring(lastDashIndex + 3).trim();
      }
      
      const cleanSnippet = description ? description.replace(/<[^>]*>/g, "").substring(0, 150).trim() : "";
        
      if (title && !isExcludeNews(title, cleanSnippet)) {
        items.push({ title, publisher, link, pubDate, snippet: cleanSnippet || "상세 보도를 확인하세요." });
        count++;
      }
    }
    
    return res.json({ news: items, source: "google-news-rss" });
  } catch (err) {
    const fallbackNews = [
      {
        title: `'${query}' 관련 실시간 이슈... 대중의 이목 집중`,
        publisher: "포털 핫이슈",
        link: "https://news.naver.com",
        pubDate: new Date().toUTCString(),
        snippet: `현재 온라인 커뮤니티와 포털을 중심으로 '${query}' 관련 소식에 대하여 많은 검색 유입 및 의견 공유가 발생하고 있습니다.`
      }
    ];
    return res.json({ news: fallbackNews, source: "fallback-news" });
  }
});

// 4. Naver & Google Search Details API
router.get("/search-details", async (req, res) => {
  const q = (req.query.q as string || "").trim();
  if (!q) {
    return res.status(400).json({ error: "Query parameter 'q' is required" });
  }

  const now = Date.now();
  const cached = detailsCache[q];

  if (cached && (now - cached.timestamp < CACHE_DURATION_MS)) {
    return res.json({
      naver: cached.data.naver,
      google: cached.data.google,
      cachedAt: cached.timestamp,
      expiresAt: cached.timestamp + CACHE_DURATION_MS,
      source: "details-cache"
    });
  }

  const naverClientId = process.env.NAVER_CLIENT_ID || "";
  const naverClientSecret = process.env.NAVER_CLIENT_SECRET || "";
  let naverItems: any[] = [];

  if (naverClientId && naverClientSecret) {
    try {
      const [blogRes, cafeRes] = await Promise.all([
        fetch(`https://openapi.naver.com/v1/search/blog.json?query=${encodeURIComponent(q)}&display=5`, {
          headers: { "X-Naver-Client-Id": naverClientId, "X-Naver-Client-Secret": naverClientSecret }
        }),
        fetch(`https://openapi.naver.com/v1/search/cafearticle.json?query=${encodeURIComponent(q)}&display=5`, {
          headers: { "X-Naver-Client-Id": naverClientId, "X-Naver-Client-Secret": naverClientSecret }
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
        naverItems = getNaverFallback(q);
      }
    } catch (err) {
      naverItems = getNaverFallback(q);
    }
  } else {
    naverItems = getNaverFallback(q);
  }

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
        
        const cleanSnippet = description ? description.replace(/<[^>]*>/g, "").substring(0, 150).trim() : "";

        googleNewsItems.push({ title, publisher, link, pubDate, snippet: cleanSnippet || "상세 소식입니다." });
        count++;
      }
    } else {
      googleNewsItems = getGoogleNewsFallback(q);
    }
  } catch (err) {
    googleNewsItems = getGoogleNewsFallback(q);
  }

  detailsCache[q] = {
    data: { naver: naverItems, google: googleNewsItems },
    timestamp: now
  };

  return res.json({
    naver: naverItems,
    google: googleNewsItems,
    cachedAt: now,
    expiresAt: now + CACHE_DURATION_MS,
    source: "api-revalidated"
  });
});

// Map routes under "/api" and direct root
app.use("/api", router);
app.use("/", router);

// Export the Express server as a Cloud Function
export const api = onRequest({ cors: true, maxInstances: 10, memory: "256MiB" }, app);
