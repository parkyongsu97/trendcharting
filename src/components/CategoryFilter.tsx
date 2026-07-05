import {
  Flame,
  Music,
  Gamepad2,
  Newspaper,
  Sparkles,
  LucideIcon,
} from "lucide-react";
import { YOUTUBE_CATEGORY_IDS } from "../types";

export interface Category {
  id: string;
  label: string;
  icon: LucideIcon;
  description: string;
}

export const CATEGORIES: Category[] = [
  { id: YOUTUBE_CATEGORY_IDS.ALL, label: "종합", icon: Flame, description: "현재 가장 뜨겁게 달아오르고 있는 인기 비디오 전체" },
  { id: YOUTUBE_CATEGORY_IDS.GAMING, label: "게임", icon: Gamepad2, description: "정규 매드무비, 화제의 공략 배틀 및 신작 업데이트" },
  { id: YOUTUBE_CATEGORY_IDS.CULTURE_LIFE, label: "컬처 & 라이프", icon: Sparkles, description: "영화, 예능, 스포츠, 테크, 일상 브이로그, 먹방 및 기타 콘텐츠를 아우르는 복합 카테고리" },
  { id: YOUTUBE_CATEGORY_IDS.NEWS, label: "뉴스/정치", icon: Newspaper, description: "속보 및 팩트체크 시사 브리핑, 깊이 있는 시각 제공" }
];

interface CategoryFilterProps {
  activeCategory: string;
  onCategoryChange: (id: string) => void;
}

export default function CategoryFilter({
  activeCategory,
  onCategoryChange,
}: CategoryFilterProps) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        {/* 모바일 및 태블릿 화면 잘림 방지를 위한 반응형 랩 레이아웃 (가운데 정렬) */}
        <div 
          className="flex-1 flex flex-wrap justify-center gap-1.5 sm:gap-2 py-1"
        >
          {CATEGORIES.map((category) => {
            const Icon = category.icon;
            const isActive = activeCategory === category.id;
            return (
              <button
                key={category.id}
                id={`cat-filter-tab-${category.id}`}
                onClick={() => onCategoryChange(category.id)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-2 sm:px-4 sm:py-2.5 text-xs font-bold transition-all duration-200 active:scale-95 ${
                  isActive
                    ? "bg-red-600 border border-red-600 text-white shadow-md shadow-red-500/25 dark:bg-red-500 dark:border-red-500 dark:shadow-red-500/10"
                    : "bg-white border border-gray-200 text-neutral-600 hover:bg-gray-50 dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-800"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{category.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 현재 선택된 카테고리 상세 안내 설명 (가운데 정렬) */}
      <p className="text-xs text-neutral-400 dark:text-neutral-500 leading-relaxed text-center pl-1">
        * {CATEGORIES.find((c) => c.id === activeCategory)?.description}
      </p>
    </div>
  );
}
