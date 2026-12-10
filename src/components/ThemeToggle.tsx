import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export function ThemeToggle({
  variant = 'icon',
  className = '',
}: {
  variant?: 'icon' | 'segmented';
  className?: string;
}) {
  const { theme, setTheme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  if (variant === 'segmented') {
    return (
      <div
        role="group"
        aria-label="Color appearance"
        className={`inline-flex items-center p-1 rounded-xl bg-[#F5F5F7] dark:bg-[#252528] border border-black/[0.06] dark:border-white/[0.08] ${className}`}
      >
        <button
          type="button"
          onClick={() => setTheme('light')}
          aria-pressed={!isDark}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            !isDark
              ? 'bg-white text-[#1D1D1F] shadow-xs'
              : 'text-[#A1A1A6] hover:text-[#F5F5F7]'
          }`}
        >
          <Sun className="w-3.5 h-3.5" />
          Light
        </button>
        <button
          type="button"
          onClick={() => setTheme('dark')}
          aria-pressed={isDark}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            isDark
              ? 'bg-[#1C1C1E] text-[#F5F5F7] shadow-xs border border-white/[0.08]'
              : 'text-[#6E6E73] hover:text-[#1D1D1F]'
          }`}
        >
          <Moon className="w-3.5 h-3.5" />
          Dark
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`apple-btn inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#F5F5F7] dark:bg-[#1C1C1E] text-[#1D1D1F] dark:text-[#F5F5F7] border border-black/[0.07] dark:border-white/[0.1] hover:bg-[#EBEBEF] dark:hover:bg-[#2C2C2E] cursor-pointer shrink-0 ${className}`}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-[#FFD60A]" />
      ) : (
        <Moon className="w-4 h-4 text-[#1D1D1F]" />
      )}
    </button>
  );
}
