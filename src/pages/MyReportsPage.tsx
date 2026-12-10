import React, { useState } from 'react';
import { Trash2, Eye, AlertCircle, Camera } from 'lucide-react';
import type { AppPage, ClaimRecord, ItemMatch, ItemReport } from '../types';
import { deleteReportById } from '../lib/firestoreService';
import { ItemImage } from '../components/ItemImage';
import { LiveRecoveryTracker } from '../components/LiveRecoveryTracker';
import { computeLiveRecoveryItem } from '../lib/recoveryTracking';

interface MyReportsPageProps {
  reports: ItemReport[];
  matches: ItemMatch[];
  claims: ClaimRecord[];
  onSelectReport: (report: ItemReport) => void;
  onSelectMatch: (match: ItemMatch) => void;
  onSelectClaim: (claim: ClaimRecord) => void;
  onRefresh: () => Promise<void>;
  onNavigate: (page: AppPage) => void;
}

type ReportsTab = 'tracking' | 'lost' | 'found' | 'history';

export function MyReportsPage({
  reports,
  matches,
  claims,
  onSelectReport,
  onSelectMatch,
  onSelectClaim,
  onRefresh,
  onNavigate,
}: MyReportsPageProps) {
  const [tab, setTab] = useState<ReportsTab>('tracking');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const trackedAll = reports.map((r) => computeLiveRecoveryItem(r, matches, claims));
  const lostList = trackedAll.filter((item) => item.report.type === 'lost');
  const foundList = trackedAll.filter((item) => item.report.type === 'found');
  const historyList = trackedAll.filter((item) => item.stage.key === 'returned');

  const tableRows =
    tab === 'lost' ? lostList : tab === 'found' ? foundList : tab === 'history' ? historyList : [];

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setActionError('');
    try {
      await deleteReportById(id);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete report.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-7">
      {actionError && (
        <div className="p-4 rounded-2xl bg-[#FFF2F2] dark:bg-[#FF453A]/15 text-xs text-[#B91C1C] dark:text-[#FF6961] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7]">
            My Reports &amp; Recovery History
          </h1>
          <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] mt-1">
            Monitor live recovery progress across your lost reports, found submissions, and
            completed returns.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center p-1 bg-[#F5F5F7] dark:bg-[#1C1C1F] rounded-xl self-start">
          {(
            [
              { id: 'tracking', label: `Live Tracking (${reports.length})` },
              { id: 'lost', label: `My Lost (${lostList.length})` },
              { id: 'found', label: `My Found (${foundList.length})` },
              { id: 'history', label: `Recovery History (${historyList.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-[10px] transition-all whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                  : 'text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'tracking' ? (
        <LiveRecoveryTracker
          reports={reports}
          matches={matches}
          claims={claims}
          onSelectReport={onSelectReport}
          onSelectMatch={onSelectMatch}
          onSelectClaim={onSelectClaim}
          onNavigate={onNavigate}
        />
      ) : tableRows.length === 0 ? (
        <div className="apple-card rounded-[26px] p-14 text-center">
          <p className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1">
            {tab === 'history'
              ? 'No recovered items yet'
              : tab === 'lost'
              ? 'No lost reports submitted'
              : 'No found items submitted'}
          </p>
          <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] max-w-md mx-auto mb-6">
            {tab === 'history'
              ? 'Items that complete ownership verification and return handoff will be archived here.'
              : 'Submit a lost or found item report to start automated AI matching and live tracking.'}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('report-lost')}
              className="apple-btn apple-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer"
            >
              <AlertCircle className="w-4 h-4 btn-icon" />
              I Lost Something
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report-found')}
              className="apple-btn apple-btn-secondary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] rounded-full cursor-pointer"
            >
              <Camera className="w-4 h-4 btn-icon" />
              I Found Something
            </button>
          </div>
        </div>
      ) : (
        <div className="apple-card rounded-[24px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-black/[0.06] dark:border-white/[0.08] text-xs font-medium text-[#86868B] dark:text-[#A1A1A6] bg-[#F5F5F7]/60 dark:bg-[#1C1C1F]/80">
                  <th className="py-3.5 px-5">Item</th>
                  <th className="py-3.5 px-4">Role</th>
                  <th className="py-3.5 px-4">Location</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Live Stage</th>
                  <th className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.07] text-sm">
                {tableRows.map(({ report: rep, stage, userRole }) => (
                  <tr key={rep.id} className="group apple-list-row">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3.5">
                        <div className="w-12 h-9 rounded-lg overflow-hidden shrink-0 border border-black/[0.06] dark:border-white/[0.08]">
                          <ItemImage
                            src={rep.imageUrl}
                            alt={rep.title}
                            category={rep.category}
                            className="w-full h-full apple-img-zoom"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#0071E3] dark:group-hover:text-[#0A84FF] transition-colors truncate max-w-[220px]">
                            {rep.title}
                          </p>
                          <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">{rep.category}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          userRole === 'finder'
                            ? 'text-[#0071E3] dark:text-[#0A84FF]'
                            : 'text-[#D97706] dark:text-[#FFB340]'
                        }`}
                      >
                        {userRole === 'finder' ? 'Finder' : 'Owner'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#86868B] dark:text-[#A1A1A6] max-w-[200px] truncate">
                      {rep.location}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#86868B] dark:text-[#A1A1A6] tabular-nums whitespace-nowrap">
                      {rep.eventDate}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          stage.key === 'returned'
                            ? 'text-[#1D7A38] dark:text-[#30D158]'
                            : stage.key === 'approved' || stage.key === 'match_found'
                            ? 'text-[#0071E3] dark:text-[#0A84FF]'
                            : rep.status === 'flagged' || rep.status === 'removed'
                            ? 'text-[#B91C1C] dark:text-[#FF6961]'
                            : 'text-[#1D1D1F] dark:text-[#F5F5F7]'
                        }`}
                      >
                        {stage.label}
                      </span>
                      <p className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">{stage.meaning}</p>
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectReport(rep)}
                          className="apple-btn p-2 text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] rounded-full hover:bg-[#F5F5F7] dark:hover:bg-white/[0.08] cursor-pointer"
                          title="View Details"
                        >
                          <Eye className="w-4 h-4 btn-icon" />
                        </button>
                        {stage.key !== 'returned' && (
                          <button
                            type="button"
                            disabled={deletingId === rep.id}
                            onClick={() => handleDelete(rep.id)}
                            className="apple-btn p-2 text-[#86868B] dark:text-[#A1A1A6] hover:text-[#B91C1C] dark:hover:text-[#FF6961] rounded-full hover:bg-[#FFF2F2] dark:hover:bg-[#FF453A]/15 cursor-pointer disabled:opacity-50"
                            title="Delete Report"
                          >
                            <Trash2 className="w-4 h-4 btn-icon" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
