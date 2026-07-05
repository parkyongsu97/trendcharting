import { useState, useEffect } from "react";
import { X, Eye, ThumbsUp, MessageSquare, Calendar, ChevronDown, ChevronUp, ExternalLink, Youtube, Search } from "lucide-react";
import { YouTubeVideo } from "../types";
import { formatViews, formatTimeAgo, getCleanVideoId } from "../utils/youtube";

interface VideoModalProps {
  video: YouTubeVideo | null;
  onClose: () => void;
  onPlayError?: (videoId: string) => void;
}

export default function VideoModal({ video, onClose, onPlayError }: VideoModalProps) {
  const [isDescExpanded, setIsDescExpanded] = useState(false);
  const [playError, setPlayError] = useState(false);

  // Esc 키를 누르면 모달을 부드럽게 닫습니다.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    // 모달 활성화 시 스크롤 제한
    if (video) {
      document.body.style.overflow = "hidden";
      // 비디오 ID 무결성 검증 로그 추가
      console.log("Current Video ID:", video.id);
      setPlayError(false); // 새로운 영상이 켜졌을 때 에러 상태 초기화
    }
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [video, onClose]);

  if (!video) return null;

  const cleanId = getCleanVideoId(video.id);

  const publishedDateFormatted = new Date(video.publishedAt).toLocaleDateString("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(video.title)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 lg:p-8">
      {/* 백드롭 흐림 배경 */}
      <div
        id="modal-backdrop"
        onClick={onClose}
        className="absolute inset-0 bg-black/75 backdrop-blur-md transition-opacity duration-300"
      />

      {/* 모달 박스 컨테이너 */}
      <div className="relative z-10 flex h-full max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl transition-all duration-300 dark:bg-neutral-900 border border-neutral-200/50 dark:border-neutral-800">
        
        {/* 상단 닫기 플로팅 버튼 */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md hover:bg-black/80 transition-all hover:scale-105 active:scale-95 shadow-sm"
          id="modal-close-btn"
        >
          <X className="h-5 w-5" />
        </button>

        {/* 비디오 재생 영역 (16:9 비율 유지) */}
        <div className="relative w-full aspect-video bg-black shrink-0 flex items-center justify-center overflow-hidden">
          {playError ? (
            <div className="flex flex-col items-center justify-center p-6 text-center select-none w-full h-full bg-[#0D0D0D]">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500/10 text-red-500 mb-4 ring-1 ring-red-500/25">
                <Search className="h-8 w-8 text-red-500" />
              </div>
              <h3 className="text-sm font-black text-white sm:text-base">
                이 영상은 외부 재생이 제한되었습니다. 유튜브에서 제목으로 검색해 보세요!
              </h3>
              <p className="text-xs text-neutral-400 mt-2.5 mb-6 max-w-md leading-relaxed">
                해당 영상의 저작권 소지자 제한, 또는 소스코드 공유 제한 등으로 인해 플레이어 구동이 불가능합니다. 아래 검색 버튼을 눌러 공식 유튜브 사이트에서 우회하여 쉽게 시청해 보세요.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <a
                  href={searchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5.5 py-3 text-xs font-black text-white shadow-lg shadow-red-600/30 hover:bg-red-700 hover:shadow-red-700/40 active:scale-95 transition-all"
                >
                  <Search className="h-4.5 w-4.5" />
                  <span>유튜브에서 제목으로 검색하기</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <a
                  href={`https://www.youtube.com/watch?v=${cleanId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 px-5.5 py-3 text-xs font-bold text-neutral-300 active:scale-95 transition-all border border-neutral-700/50"
                >
                  <Youtube className="h-4 w-4" />
                  <span>직접 주소로 보기</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="absolute inset-0 w-full h-full">
              <iframe
                src={`https://www.youtube.com/embed/${cleanId}?autoplay=1&rel=0&modestbranding=1&origin=${encodeURIComponent(
                  typeof window !== "undefined" ? window.location.origin : ""
                )}`}
                title={video.title}
                className="absolute inset-0 w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
          )}
        </div>

        {/* 에러 대비용 폴백(Fallback) UI Bar (재생 성공할 때도 하단에 상시 백업 클릭용으로 제공) */}
        {!playError && (
          <div className="flex items-center justify-between gap-4 border-b border-gray-100 bg-neutral-50 px-5 py-3 dark:border-neutral-800/80 dark:bg-neutral-900/50 shrink-0">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500"></span>
              </span>
              <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                영상이 재생되지 않거나 고화질 시청을 원하시나요?
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setPlayError(true);
                  if (onPlayError) {
                    onPlayError(video.id);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 px-3.5 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900 active:scale-95 transition-all cursor-pointer"
                title="이 영상의 외부 재생 불가 상태를 신고하고 목록에서 숨깁니다."
              >
                <span>재생 불가 신고</span>
              </button>
              <a
                href={searchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 px-3.5 py-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 active:scale-95 transition-all"
              >
                <Search className="h-3.5 w-3.5" />
                <span>제목 검색</span>
              </a>
              <a
                href={`https://www.youtube.com/watch?v=${cleanId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-red-700 active:scale-95 transition-all dark:bg-red-500 dark:hover:bg-red-600"
              >
                <Youtube className="h-4 w-4" />
                <span>직접 보기</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        )}

        {/* 상세 메타데이터 스크롤 레이아웃 */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6 scrollbar-thin">
          
          {/* 타이틀 영역 */}
          <div>
            <h2 className="font-sans text-lg font-bold leading-snug tracking-tight text-neutral-900 dark:text-white sm:text-xl">
              {video.title}
            </h2>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4 dark:border-neutral-800">
              <span className="font-sans text-sm font-semibold text-red-600 hover:underline dark:text-red-400">
                {video.channelTitle}
              </span>
              <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-neutral-400">
                <Calendar className="h-4 w-4" />
                <span>업로드일: {publishedDateFormatted} ({formatTimeAgo(video.publishedAt)})</span>
              </div>
            </div>
          </div>

          {/* 주요 통계 카드 그리드 */}
          <div className="mt-5 grid grid-cols-2 gap-3.5 sm:grid-cols-3">
            <div className="flex items-center gap-2.5 rounded-xl bg-gray-50 p-3.5 dark:bg-neutral-800/40">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-400">
                <Eye className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider dark:text-neutral-500">조회수</p>
                <p className="font-mono text-xs font-bold text-neutral-800 dark:text-neutral-200">
                  {video.viewCount.toLocaleString()}회
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 rounded-xl bg-gray-50 p-3.5 dark:bg-neutral-800/40">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
                <ThumbsUp className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider dark:text-neutral-500">좋아요</p>
                <p className="font-mono text-xs font-bold text-neutral-800 dark:text-neutral-200">
                  {video.likeCount ? `${video.likeCount.toLocaleString()}개` : "비공개"}
                </p>
              </div>
            </div>

            <div className="col-span-2 flex items-center gap-2.5 rounded-xl bg-gray-50 p-3.5 dark:bg-neutral-800/40 sm:col-span-1">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400">
                <MessageSquare className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider dark:text-neutral-500">댓글수</p>
                <p className="font-mono text-xs font-bold text-neutral-800 dark:text-neutral-200">
                  {video.commentCount ? `${video.commentCount.toLocaleString()}개` : "기능 해제"}
                </p>
              </div>
            </div>
          </div>

          {/* 태그 영역 */}
          {video.tags && video.tags.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-1.5">
              {video.tags.slice(0, 8).map((tag, i) => (
                <span
                  key={i}
                  className="rounded-lg bg-neutral-100 px-2.5 py-1 text-[11px] font-semibold text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 transition"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}

          {/* 상세 디스크립션 버퍼박스 */}
          <div className="mt-5 rounded-xl border border-gray-100 bg-neutral-50/50 p-4 transition-colors duration-300 dark:border-neutral-800 dark:bg-neutral-950/60">
            <h4 className="text-xs font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-widest mb-2">동영상 세부 정보</h4>
            
            <p className={`whitespace-pre-wrap font-sans text-xs leading-relaxed text-neutral-700 dark:text-neutral-300 ${!isDescExpanded ? "line-clamp-3" : "line-clamp-none"}`}>
              {video.description || "등록된 상세 정보 설명이 존재하지 않습니다."}
            </p>

            <button
              onClick={() => setIsDescExpanded(!isDescExpanded)}
              className="mt-3.5 inline-flex items-center gap-1.5 text-xs font-bold text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
            >
              {isDescExpanded ? (
                <>
                  <span>간략히 보기</span>
                  <ChevronUp className="h-4.5 w-4.5" />
                </>
              ) : (
                <>
                  <span>더 읽어보기</span>
                  <ChevronDown className="h-4.5 w-4.5" />
                </>
              )}
            </button>
          </div>
          
        </div>
      </div>
    </div>
  );
}
