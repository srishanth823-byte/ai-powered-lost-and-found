import React, { useMemo, useState } from 'react';
import { Search, ArrowLeft, MapPin } from 'lucide-react';
import {
  CAMPUS_ZONES,
  ITEM_CATEGORIES,
  type AppPage,
  type ItemReport,
} from '../types';
import { ItemImage } from '../components/ItemImage';
import { MagneticButton } from '../components/MotionPrimitives';
import { ThemeToggle } from '../components/ThemeToggle';

interface SearchItemsPageProps {
  reports: ItemReport[];
  isAuthenticated: boolean;
  onSelectReport: (report: ItemReport) => void;
  onNavigate: (page: AppPage) => void;
}

export function SearchItemsPage({
  reports,
  isAuthenticated,
  onSelectReport,
  onNavigate,
}: SearchItemsPageProps) {
  const [queryText, setQueryText] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'found' | 'lost'>('found');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return reports.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (zoneFilter !== 'all' && item.campusZone !== zoneFilter) return false;
      if (dateFilter && item.eventDate < dateFilter) return false;
      if (!q) return true;
      const haystack = [
        item.title,
        item.description,
        item.location,
        item.campusZone,
        item.category,
        item.aiSummary,
        ...(item.aiTags || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [reports, queryText, typeFilter, categoryFilter, zoneFilter, dateFilter]);

  const content = (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] mb-1">
            {typeFilter === 'found'
              ? 'Owner Search · Turned-In Belongings'
              : typeFilter === 'lost'
              ? 'Missing Reports Across Campus'
              : 'All Campus Reports'}
          </p>
          <h1 className="text-3xl font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7]">
            Search Found Items
          </h1>
          <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] mt-1">
            Search belongings turned in by finders using item name, category, location, date, or
            keywords.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-[#F5F5F7] dark:bg-[#1C1C1F] rounded-xl self-start">
          {(['found', 'lost', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setTypeFilter(tab)}
              className={`px-4 py-1.5 text-xs font-semibold rounded-[10px] transition-all whitespace-nowrap cursor-pointer ${
                typeFilter === tab
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                  : 'text-[#86868B] dark:text-[#98989D] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
              }`}
            >
              {tab === 'found' ? 'Found Items' : tab === 'lost' ? 'Lost Reports' : 'All'}
            </button>
          ))}
        </div>
      </div>

      {/* Minimal Filter Bar */}
      <div className="rounded-2xl bg-[#F5F5F7] dark:bg-[#141416] border border-transparent dark:border-white/[0.07] p-3 grid sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
        <div className="lg:col-span-5 relative">
          <Search className="w-4 h-4 text-[#86868B] dark:text-[#98989D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search by item name, brand, color, or room..."
            className="apple-input pl-10 pr-3.5 py-2 text-sm border-transparent"
          />
        </div>

        <div className="lg:col-span-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="apple-input px-3 py-2 text-sm border-transparent"
          >
            <option value="all">All Categories</option>
            {ITEM_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <select
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            aria-label="Filter by campus zone"
            className="apple-input px-3 py-2 text-sm border-transparent"
          >
            <option value="all">All Campus Zones</option>
            {CAMPUS_ZONES.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter from date"
            className="apple-input px-3 py-2 text-sm font-mono border-transparent"
          />
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-[#86868B] dark:text-[#98989D]">
        <span className="font-mono tabular-nums">
          {filtered.length} of {reports.length} items
        </span>
        {(queryText || categoryFilter !== 'all' || zoneFilter !== 'all' || dateFilter) && (
          <button
            type="button"
            onClick={() => {
              setQueryText('');
              setCategoryFilter('all');
              setZoneFilter('all');
              setDateFilter('');
            }}
            className="font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer"
          >
            Reset filters
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="apple-card rounded-[24px] p-14 text-center">
          <p className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1">
            No matching items found
          </p>
          <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] max-w-md mx-auto mb-6">
            Try clearing a filter, or report what you lost so Retrace AI alerts you automatically
            when a finder submits a match.
          </p>
          <MagneticButton
            onClick={() => onNavigate('report-lost')}
            className="apple-btn-primary px-5 py-2.5 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer"
          >
            I Lost Something
          </MagneticButton>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectReport(item)}
              className="text-left apple-card apple-card-hover rounded-[22px] overflow-hidden group flex flex-col cursor-pointer"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#F5F5F7] dark:bg-[#1C1C1F]">
                <ItemImage
                  src={item.imageUrl}
                  alt={item.title}
                  category={item.category}
                  className="w-full h-full apple-img-zoom"
                />
              </div>

              <div className="p-5 flex-1 flex flex-col">
                <div className="flex items-center gap-1.5 text-xs text-[#86868B] dark:text-[#98989D] mb-2">
                  <span
                    className={`font-semibold ${
                      item.type === 'found'
                        ? 'text-[#0071E3] dark:text-[#0A84FF]'
                        : 'text-[#D97706] dark:text-[#FF9F0A]'
                    }`}
                  >
                    {item.type === 'found' ? 'Found' : 'Lost'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{item.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{item.status.replace('_', ' ')}</span>
                </div>

                <h2 className="text-[16px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#0071E3] dark:group-hover:text-[#0A84FF] transition-colors mb-1.5">
                  {item.title}
                </h2>
                <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] line-clamp-2 mb-4 flex-1 leading-relaxed">
                  {item.description}
                </p>

                <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between text-xs text-[#86868B] dark:text-[#98989D]">
                  <span className="inline-flex items-center gap-1 truncate max-w-[65%]">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.campusZone || item.location}</span>
                  </span>
                  <span className="font-mono tabular-nums shrink-0">{item.eventDate}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-white dark:bg-[#0B0B0D]">
        <header className="sticky top-0 z-20 bg-white/80 dark:bg-[#0B0B0D]/80 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08]">
          <div className="max-w-[1160px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="text-[19px] font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7] hover:text-[#0071E3] dark:hover:text-[#0A84FF] transition-colors cursor-pointer"
            >
              Retrace
            </button>
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="hidden sm:inline-flex items-center gap-1.5 apple-nav-link apple-link text-[13px] font-medium text-[#86868B] dark:text-[#98989D] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 btn-arrow-left" />
              Home
            </button>
            <div className="flex items-center gap-2.5 shrink-0">
              <ThemeToggle />
              <MagneticButton
                onClick={() => onNavigate('login')}
                className="apple-btn-primary px-4 py-1.5 text-[13px] font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer"
              >
                Sign In
              </MagneticButton>
            </div>
          </div>
        </header>
        <main className="max-w-[1160px] mx-auto px-6 py-10">{content}</main>
      </div>
    );
  }

  return content;
}
