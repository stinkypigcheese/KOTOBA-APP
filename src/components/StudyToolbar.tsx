import type { User } from 'firebase/auth';
import { Eye, EyeOff, Flame, Search, X } from 'lucide-react';
import { lazy, Suspense } from 'react';
import type { FilterState, KotobaEntry } from '../types/kotoba';

const JsonBackupControls = lazy(() => import('./JsonBackupControls'));

interface StudyToolbarProps {
  entries: KotobaEntry[];
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  filters: Omit<FilterState, 'search'>;
  onFiltersChange: (next: Omit<FilterState, 'search'>) => void;
  onResetAllFilters: () => void;
  weeks: string[];
  categories: string[];
  totalCount: number;
  filteredCount: number;
  weakCount: number;
  masteredCount: number;
  hideRomaji: boolean;
  onToggleHideRomaji: () => void;
  studyMode: boolean;
  onToggleStudyMode: () => void;
  onImportEntries: (entries: KotobaEntry[]) => Promise<void>;
  onNotify: (message: string) => void;
  user: User | null;
  syncStatusMessage?: string | null;
}

export function StudyToolbar({
  entries,
  searchInput,
  onSearchInputChange,
  filters,
  onFiltersChange,
  onResetAllFilters,
  weeks,
  categories,
  totalCount,
  filteredCount,
  weakCount,
  masteredCount,
  hideRomaji,
  onToggleHideRomaji,
  studyMode,
  onToggleStudyMode,
  onImportEntries,
  onNotify,
  user,
  syncStatusMessage,
}: StudyToolbarProps) {
  const hasActiveFilters =
    searchInput.trim() !== '' ||
    filters.week !== 'All' ||
    filters.category !== 'All' ||
    filters.drillWeakOnly;

  const controlBase =
    'h-10 px-3 text-sm rounded-lg border border-[#2B2E34] bg-[#1A1C1F] text-[#ECEAE4] placeholder:text-[#8E8B82] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6CA0DC] transition-colors';

  const toggleButtonClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6CA0DC] ${
      active
        ? 'bg-[#2B5C8A] text-white border-[#2B5C8A]'
        : 'bg-[#1A1C1F] text-[#CFCBC2] border-[#2B2E34] hover:border-[#3E434C] hover:text-[#ECEAE4]'
    }`;

  return (
    <section aria-label="Notebook filters and study controls" className="space-y-3">
      {/* Compact heading + metadata + lazy JSON Backup actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-[22px] font-semibold tracking-tight text-[#ECEAE4] leading-tight [text-wrap:balance]">
            Weekly Vocabulary Notes
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9E9B93] tabular-nums mt-0.5">
            <span>
              {filteredCount === totalCount
                ? `${totalCount} ${totalCount === 1 ? 'word' : 'words'}`
                : `${filteredCount} of ${totalCount} shown`}
            </span>
            <span aria-hidden="true">·</span>
            <span>{weakCount} to practice</span>
            <span aria-hidden="true">·</span>
            <span>{masteredCount} mastered</span>
            <span aria-hidden="true">·</span>
            <span>
              {user
                ? `Cloud synced (${user.displayName?.split(' ')[0] || 'Google'})`
                : 'Guest notebook (local)'}
            </span>
            {syncStatusMessage && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#6CA0DC] font-medium">{syncStatusMessage}</span>
              </>
            )}
          </div>
        </div>

        <Suspense
          fallback={
            <div className="flex items-center gap-2 shrink-0" aria-hidden="true">
              <div className="h-9 w-[104px] rounded-lg border border-[#2B2E34] bg-[#1A1C1F]" />
              <div className="h-9 w-[104px] rounded-lg border border-[#2B2E34] bg-[#1A1C1F]" />
            </div>
          }
        >
          <JsonBackupControls
            entries={entries}
            onImportEntries={onImportEntries}
            onNotify={onNotify}
          />
        </Suspense>
      </div>

      {/* Single horizontal row on tablet & desktop: Search + All Weeks + All Categories */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-[#8E8B82] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => onSearchInputChange(e.target.value)}
            placeholder="Search Kana, Romaji, meaning, or context..."
            aria-label="Search vocabulary notes"
            className={`${controlBase} w-full pl-9 pr-8`}
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => onSearchInputChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#8E8B82] hover:text-[#ECEAE4] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 md:flex items-center gap-2 shrink-0">
          <select
            aria-label="Filter by week"
            value={filters.week}
            onChange={(e) => onFiltersChange({ ...filters, week: e.target.value })}
            className={`${controlBase} w-full md:w-40 lg:w-44 cursor-pointer`}
          >
            <option value="All">All Weeks</option>
            {weeks.map((week) => (
              <option key={week} value={week}>
                {week}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            value={filters.category}
            onChange={(e) => onFiltersChange({ ...filters, category: e.target.value })}
            className={`${controlBase} w-full md:w-44 lg:w-48 cursor-pointer`}
          >
            <option value="All">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Compact Study Mode toggles row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={hideRomaji}
            onClick={onToggleHideRomaji}
            className={toggleButtonClass(hideRomaji)}
          >
            {hideRomaji ? (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            Hide Romaji
          </button>

          <button
            type="button"
            aria-pressed={studyMode}
            onClick={onToggleStudyMode}
            className={toggleButtonClass(studyMode)}
          >
            Study Mode
          </button>

          <button
            type="button"
            aria-pressed={filters.drillWeakOnly}
            onClick={() =>
              onFiltersChange({
                ...filters,
                drillWeakOnly: !filters.drillWeakOnly,
              })
            }
            className={toggleButtonClass(filters.drillWeakOnly)}
          >
            <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            Drill Weak Words
          </button>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetAllFilters}
            className="text-xs font-medium text-[#6CA0DC] hover:underline cursor-pointer whitespace-nowrap"
          >
            Reset filters
          </button>
        )}
      </div>
    </section>
  );
}
