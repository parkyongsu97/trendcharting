"use client";

import React, { useState } from "react";
import { Play, Flame, Eye } from "lucide-react";
import { YouTubeVideo } from "../types";
import { formatViews, formatTimeAgo, formatDuration, getCleanVideoId, checkIsShorts } from "../utils/youtube";

interface VideoCardProps {
  video: YouTubeVideo;
  onSelect: (video: YouTubeVideo) => void;
  index: number;
  isFeatured?: boolean;
  key?: string;
}

export default function VideoCard({ video, onSelect, index, isFeatured = false }: VideoCardProps) {
  // 실제 썸네일 해상 상태에 이상이 있어 404가 날 경우 해당 영상 카드를 아예 unmount하는 상태값
  const [isValidVideo, setIsValidVideo] = useState(true);

  if (!isValidVideo) {
    // 썸네일 로딩 실패 시 UI 보호를 위해 즉시 unmount 처리
    return null;
  }

  const isShorts = checkIsShorts(video);

  const isValidId = video && video.id && video.id !== "undefined";
  const cleanId = getCleanVideoId(video?.id);

  /*
   * [3. 클릭 핸들러 및 폴백(Fallback) 로직 구현]
   * 사용자가 비디오 카드를 클릭했을 때 모바일 유튜브 네이티브 앱을 딥링크로 열어줍니다.
   * 기기에 따라 분기하여 안드로이드는 공식 Intent 규격을, iOS는 setTimeout + document.hidden 방어 로직을 적용합니다.
   */
  const handleVideoClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isValidId) {
      console.warn("[DANGER] Attempted to click a video with an invalid/undefined ID:", video);
      return;
    }

    const userAgent = typeof window !== "undefined" ? navigator.userAgent.toLowerCase() : "";
    const isIOS = /iphone|ipad|ipod/.test(userAgent);
    const isAndroid = /android/.test(userAgent);
    const videoId = cleanId;

    const webUrl = isShorts
      ? `https://www.youtube.com/shorts/${videoId}`
      : `https://www.youtube.com/watch?v=${videoId}`;

    // [PC 및 예외 환경]
    if (!isIOS && !isAndroid) {
      onSelect(video);
      return;
    }

    // [1. 안드로이드(Android) Intent 로직]
    if (isAndroid) {
      const androidFallbackUrl = isShorts
        ? `https://www.youtube.com/shorts/${videoId}`
        : `https://www.youtube.com/watch?v=${videoId}`;

      const androidUrl = `intent://www.youtube.com/watch?v=${videoId}#Intent;package=com.google.android.youtube;scheme=https;S.browser_fallback_url=${encodeURIComponent(androidFallbackUrl)};end;`;
      
      window.location.href = androidUrl;
      return;
    }

    // [2. iOS (아이폰/아이패드) 딥링크 및 방어 로직]
    if (isIOS) {
      const iosUrl = `youtube://watch?v=${videoId}`;
      const startTime = Date.now();

      // iOS 네이티브 유튜브 앱 실행 시도
      window.location.href = iosUrl;

      // 1.5초 무반응 시 폴백 처리를 진행
      const timeoutId = setTimeout(() => {
        const elapsedTime = Date.now() - startTime;

        if (document.hidden || elapsedTime > 2000) {
          return;
        }

        window.location.href = webUrl;
      }, 1500);

      const clearTimer = () => {
        clearTimeout(timeoutId);
        window.removeEventListener("blur", clearTimer);
        document.removeEventListener("visibilitychange", clearTimer);
      };

      window.addEventListener("blur", clearTimer);
      document.addEventListener("visibilitychange", clearTimer);
    }
  };

  const searchUrl = video?.title
    ? `https://www.youtube.com/results?search_query=${encodeURIComponent(video.title)}`
    : "#";

  // 1. Featured Bento layout (대형 주요 트렌드 전용 오버헤드 뷰)
  if (isFeatured) {
    return (
      <div
        id={`video-card-${video.id}`}
        className={`group relative flex h-full min-h-[420px] w-full flex-col justify-end overflow-hidden rounded-3xl border border-gray-200/60 bg-[#1A1A1A] text-white shadow-md transition-all duration-500 hover:shadow-2xl dark:border-neutral-800/60 ${
          isValidId 
            ? "hover:-translate-y-1.5" 
            : "cursor-not-allowed opacity-60 pointer-events-none select-none"
        }`}
      >
        {/* 썸네일 클릭 영역 (배경 전체) */}
        <div 
          className="absolute inset-0 cursor-pointer z-0"
          onClick={handleVideoClick}
          title="상세 정보 보기 및 재생"
        />

        {/* 그라데이션 및 비주얼 피커 오버레이 */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-transparent z-10 pointer-events-none opacity-85 transition-opacity group-hover:opacity-90" />
        
        {/* 전체 배경 이미지 */}
        <img
          src={video.thumbnailUrl}
          alt={video.title}
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-85 transition-transform duration-700 ease-out group-hover:scale-105"
          onError={() => {
            // 썸네일 다운로드 불가능(삭제 영상 404 에러) 시 즉시 컴포넌트 unmount 트리거
            setIsValidVideo(false);
          }}
        />

        {/* 대형 오버레이 재생 버튼 */}
        <div 
          className="absolute inset-0 z-20 flex items-center justify-center opacity-0 transition-all duration-300 group-hover:opacity-100 scale-90 group-hover:scale-100 cursor-pointer"
          onClick={handleVideoClick}
          title="상세 정보 보기 및 재생"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 shadow-xl text-white">
            <Play className="h-7 w-7 fill-current ml-1" />
          </div>
        </div>

        {/* 상단 및 재생시간 플로팅 배지 */}
        <div className="absolute top-4 right-4 z-20 rounded-lg bg-black/65 px-2.5 py-1 font-mono text-xs font-semibold backdrop-blur-md text-white pointer-events-none">
          {video.duration ? formatDuration(video.duration) : "LIVE"}
        </div>

        <div className="absolute top-4 left-4 z-20 flex gap-2 pointer-events-none">
          <span className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-black tracking-wider text-white shadow-lg backdrop-blur-md ${
            index === 0 ? "bg-amber-500 ring-2 ring-amber-300 shadow-amber-500/35" :
            index === 1 ? "bg-slate-400 ring-2 ring-slate-200 shadow-slate-400/35" :
            index === 2 ? "bg-amber-800 ring-2 ring-amber-600 shadow-amber-800/35" :
            "bg-red-600 shadow-red-600/45"
          }`}>
            {index === 0 ? "🥇 " : index === 1 ? "🥈 " : index === 2 ? "🥉 " : <Flame className="h-4 w-4 fill-current animate-bounce mr-0.5" />}
            <span>실시간 {index + 1}위 트렌드</span>
          </span>
          {isShorts && (
            <span className="rounded-full bg-blue-600 px-3.5 py-1.5 text-xs font-extrabold tracking-wider text-white shadow-md">
              Shorts
            </span>
          )}
        </div>

        {/* 절대 하단 정보 보드 */}
        <div 
          className="relative z-20 p-6 sm:p-8 w-full cursor-pointer"
          onClick={handleVideoClick}
          title="상세 정보 보기 및 재생"
        >
          <h2 className="line-clamp-2 font-display text-xl sm:text-2xl lg:text-3.5xl font-black leading-tight text-white group-hover:text-red-400 transition-colors">
            {video.title}
          </h2>
          
          <div className="mt-4 flex flex-wrap items-center gap-3.5 text-xs text-white/80 font-medium">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-white font-bold text-[10px]">
              {video.channelTitle.substring(0, 2).toUpperCase()}
            </div>
            <span>{video.channelTitle}</span>
            <span className="opacity-40">•</span>
            <span>{formatViews(video.viewCount)}</span>
            <span className="opacity-40">•</span>
            <span>{formatTimeAgo(video.publishedAt)}</span>
          </div>

        </div>
      </div>
    );
  }

  // 2. Bento Small card layout
  return (
    <div
      id={`video-card-${video.id}`}
      onClick={handleVideoClick}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm transition-all duration-300 dark:border-neutral-800/50 dark:bg-neutral-900/45 dark:hover:border-neutral-700 dark:hover:shadow-black/35 ${
        isValidId
          ? "cursor-pointer hover:-translate-y-1.5 hover:border-gray-200 hover:shadow-xl"
          : "cursor-not-allowed opacity-60 pointer-events-none select-none"
      }`}
    >
      {/* 썸네일 영역 */}
      <div 
        onClick={handleVideoClick}
        className="relative aspect-video w-full overflow-hidden bg-neutral-100 dark:bg-neutral-800 cursor-pointer"
        title="상세 정보 보기 및 재생"
      >
        <img
          src={video.thumbnailUrl}
          alt={video.title}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          onError={() => {
            // 썸네일 이미지 에러 감지 시 유령 영상으로 간주하여 해당 카드 전체 unmount
            setIsValidVideo(false);
          }}
        />

        {/* 호버 시 은은하게 노출되는 재생 대형 오버레이 */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-600 shadow-lg text-white scale-90 transition-transform duration-300 group-hover:scale-100">
            <Play className="h-4.5 w-4.5 fill-current ml-0.5" />
          </div>
        </div>

        {/* 비디오 재생시간 배지 */}
        {video.duration && (
          <span className="absolute right-2.5 bottom-2.5 rounded-md bg-neutral-950/85 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white tracking-wider">
            {formatDuration(video.duration)}
          </span>
        )}

        {/* 순위 및 카테고리 배지 */}
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 z-10">
          <span className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-black text-white shadow-md backdrop-blur-md transition-all duration-300 ${
            index === 0 ? "bg-amber-500 ring-1 ring-amber-300 animate-pulse font-extrabold" :
            index === 1 ? "bg-slate-400/95 ring-1 ring-slate-300 font-extrabold" :
            index === 2 ? "bg-amber-700/95 ring-1 ring-amber-600 font-extrabold" :
            "bg-neutral-900/85 dark:bg-neutral-950/90 border border-neutral-700/30"
          }`}>
            {index === 0 ? "🥇 " : index === 1 ? "🥈 " : index === 2 ? "🥉 " : ""}
            {index + 1}위
          </span>
          
          {isShorts && (
            <span className="rounded-lg bg-blue-600/90 px-2.5 py-1 text-[10px] font-extrabold text-white tracking-wider uppercase backdrop-blur-md shadow-md">
              Shorts
            </span>
          )}
        </div>
      </div>

      {/* 영상 정보 영역 */}
      <div className="flex flex-1 flex-col p-4.5">
        <div>
          <h3
            className="line-clamp-2 font-sans text-[14px] font-semibold text-neutral-900 group-hover:text-red-600 transition-colors dark:text-neutral-100 dark:group-hover:text-red-400 leading-snug font-medium"
            title={video.title}
          >
            {video.title}
          </h3>

          <div className="mt-2.5 flex flex-col gap-1">
            <p className="font-sans text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:underline">
              {video.channelTitle}
            </p>

            <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] font-medium text-neutral-400 dark:text-neutral-500 font-semibold">
              <span>{formatViews(video.viewCount)}</span>
              <span className="relative -top-[1px] text-neutral-300 dark:text-neutral-700">•</span>
              <span>{formatTimeAgo(video.publishedAt)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

