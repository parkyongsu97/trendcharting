import { Sun, Moon, TrendingUp, Sparkles } from "lucide-react";

interface HeaderProps {
  darkMode: boolean;
  toggleDarkMode: () => void;
}

export default function Header({
  darkMode,
  toggleDarkMode,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-gray-200 bg-white/80 backdrop-blur-md transition-colors duration-300 dark:border-neutral-800 dark:bg-neutral-900/80">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        
        {/* 앱 브랜드 로고 */}
        <div className="flex items-center gap-2.5">
          <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-500 shadow-lg shadow-indigo-500/25 text-white dark:from-blue-500 dark:via-indigo-500 dark:to-purple-500">
            <TrendingUp className="h-5.5 w-5.5" id="logo-icon" />
            <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-rose-500 text-[8px] font-bold ring-2 ring-white dark:ring-neutral-900">
              <Sparkles className="h-2 w-2 text-white fill-current" />
            </span>
          </div>
          <div>
            <h1 className="font-sans text-xl font-black tracking-tight text-neutral-900 dark:text-white flex items-center gap-1.5">
              <span>트렌드나우</span>
              <span className="text-xs bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded-md border border-indigo-100/30 dark:border-indigo-900/30 font-black tracking-wider uppercase">
                NOW
              </span>
            </h1>
          </div>
        </div>

        {/* 제어 영역 & 다크모드 */}
        <div className="flex items-center gap-3">
          {/* 다크모드 토글 */}
          <button
            id="theme-toggle-btn"
            onClick={toggleDarkMode}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 hover:bg-gray-50 text-neutral-600 transition-all dark:border-neutral-800 dark:hover:bg-neutral-800 dark:text-neutral-400"
            title={darkMode ? "라이트 모드로 전환" : "다크 모드로 전환"}
          >
            {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
        </div>
      </div>
    </header>
  );
}
