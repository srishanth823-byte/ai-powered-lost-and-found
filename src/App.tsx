import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { useAuth } from './context/AuthContext';
import {
  checkDemoSeeded,
  fetchMyReports,
  fetchPublicReports,
  fetchReportById,
  fetchUserClaims,
  fetchUserMatches,
  fetchUserNotifications,
  seedCampusDemoCatalog,
  syncMyReportsFromClaims,
} from './lib/firestoreService';
import type {
  AppNotification,
  AppPage,
  ClaimRecord,
  ItemMatch,
  ItemReport,
} from './types';
import { AppShell } from './components/AppShell';
import { PageTransition } from './components/MotionPrimitives';
import { LandingPage } from './pages/LandingPage';
import { AuthPages } from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { ReportItemPage } from './pages/ReportItemPage';
import { SearchItemsPage } from './pages/SearchItemsPage';
import { ItemDetailsPage } from './pages/ItemDetailsPage';
import { MatchesPage } from './pages/MatchesPage';
import { ClaimVerificationPage } from './pages/ClaimVerificationPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { MyReportsPage } from './pages/MyReportsPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AccountPage } from './pages/AccountPage';

const AUTH_REQUIRED_PAGES: AppPage[] = [
  'dashboard',
  'report-lost',
  'report-found',
  'matches',
  'notifications',
  'my-reports',
  'claim-verify',
  'admin',
  'account',
];

export default function App() {
  const {
    firebaseUser,
    profile,
    authReady,
    isAdmin,
    isEmailVerified,
    resendVerificationEmail,
    refreshProfile,
    logout,
  } = useAuth();

  const [page, setPage] = useState<AppPage>('landing');
  const [pendingAuthTarget, setPendingAuthTarget] = useState<AppPage | null>(null);
  const [publicReports, setPublicReports] = useState<ItemReport[]>([]);
  const [myReports, setMyReports] = useState<ItemReport[]>([]);
  const [matches, setMatches] = useState<ItemMatch[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [demoSeeded, setDemoSeeded] = useState(false);

  const [selectedReport, setSelectedReport] = useState<ItemReport | null>(null);
  const [draftClaimReport, setDraftClaimReport] = useState<ItemReport | null>(null);
  const [draftClaimMatch, setDraftClaimMatch] = useState<ItemMatch | null>(null);
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);

  const isAuthenticated = Boolean(firebaseUser);

  const refreshAllData = useCallback(async () => {
    try {
      const pub = await fetchPublicReports(50);
      setPublicReports(pub);
    } catch (err) {
      console.error('Public catalog load error:', err);
    }

    if (!firebaseUser) {
      setMyReports([]);
      setMatches([]);
      setClaims([]);
      setNotifications([]);
      return;
    }

    const uid = firebaseUser.uid;
    try {
      const [mine, userMatches, userClaims, userNotifs, seeded] = await Promise.all([
        fetchMyReports(uid),
        fetchUserMatches(uid),
        fetchUserClaims(uid),
        fetchUserNotifications(uid),
        checkDemoSeeded(),
      ]);

      // Automatically sync user's own lost/found report status if their shared claim advanced to approved/returned
      const synced = await syncMyReportsFromClaims(uid, mine, userClaims).catch(() => false);
      const latestMine = synced ? await fetchMyReports(uid).catch(() => mine) : mine;

      setMyReports(latestMine);
      setMatches(userMatches);
      setClaims(userClaims);
      setNotifications(userNotifs);
      setDemoSeeded(seeded);
    } catch (err) {
      console.error('Workspace data refresh error:', err);
    }
  }, [firebaseUser?.uid]);

  useEffect(() => {
    if (!authReady) return;
    refreshAllData();
  }, [authReady, firebaseUser?.uid, refreshAllData]);

  useEffect(() => {
    if (isAuthenticated && (page === 'login' || page === 'register')) {
      setPage(pendingAuthTarget || 'dashboard');
      setPendingAuthTarget(null);
    }
  }, [isAuthenticated, page, pendingAuthTarget]);

  const navigate = useCallback(
    (target: AppPage) => {
      if (AUTH_REQUIRED_PAGES.includes(target) && !firebaseUser) {
        setPendingAuthTarget(target);
        setPage('login');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setPage(target);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [firebaseUser]
  );

  const reportsById = useMemo(() => {
    const map = new Map<string, ItemReport>();
    for (const r of publicReports) map.set(r.id, r);
    for (const r of myReports) map.set(r.id, r);
    return map;
  }, [publicReports, myReports]);

  const handleSelectReport = (report: ItemReport) => {
    setSelectedReport(report);
    setPage('item-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartClaimFromReport = (report: ItemReport) => {
    setDraftClaimReport(report);
    setDraftClaimMatch(null);
    navigate('claim-verify');
  };

  const handleStartClaimFromMatch = async (match: ItemMatch) => {
    let foundRep = reportsById.get(match.foundReportId);
    if (!foundRep) {
      foundRep = (await fetchReportById(match.foundReportId)) || undefined;
    }
    if (foundRep) {
      setDraftClaimReport(foundRep);
      setDraftClaimMatch(match);
    }
    navigate('claim-verify');
  };

  const handleOpenNotification = (notif: AppNotification) => {
    if (notif.linkPath === 'claim-verify' && notif.relatedId) {
      setSelectedClaimId(notif.relatedId);
    }
    navigate((notif.linkPath as AppPage) || 'notifications');
  };

  const handleSeedDemo = async () => {
    if (!profile) return;
    await seedCampusDemoCatalog(profile);
    await refreshAllData();
  };

  const handleLogout = async () => {
    await logout();
    setPage('landing');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-white dark:bg-[#0B0B0D] flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="text-xl font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7]">Retrace</p>
          <p className="text-xs text-[#86868B] dark:text-[#98989D]">Preparing your workspace...</p>
        </div>
      </div>
    );
  }

  // Standalone public views with smooth Apple page transitions
  if (
    page === 'landing' ||
    page === 'login' ||
    page === 'register' ||
    (!isAuthenticated && (page === 'search' || page === 'item-detail'))
  ) {
    if ((page === 'login' || page === 'register') && isAuthenticated) {
      return null;
    }

    return (
      <AnimatePresence mode="wait">
        <PageTransition pageKey={`public-${page}`}>
          {page === 'landing' && (
            <LandingPage
              isAuthenticated={isAuthenticated}
              publicReports={publicReports}
              onNavigate={navigate}
              onSelectReport={handleSelectReport}
            />
          )}

          {(page === 'login' || page === 'register') && (
            <AuthPages mode={page} onNavigate={navigate} />
          )}

          {!isAuthenticated && page === 'search' && (
            <SearchItemsPage
              reports={publicReports}
              isAuthenticated={false}
              onSelectReport={handleSelectReport}
              onNavigate={navigate}
            />
          )}

          {!isAuthenticated && page === 'item-detail' && (
            <ItemDetailsPage
              report={selectedReport}
              isAuthenticated={false}
              onBack={() => navigate('search')}
              onStartClaim={handleStartClaimFromReport}
              onNavigate={navigate}
            />
          )}
        </PageTransition>
      </AnimatePresence>
    );
  }

  const unreadNotifications = notifications.filter((n) => !n.isRead).length;
  const activeMatchesCount = matches.filter(
    (m) => m.status === 'suggested' || m.status === 'claim_submitted'
  ).length;

  return (
    <AppShell
      currentPage={page}
      onNavigate={navigate}
      profile={profile}
      isAdmin={isAdmin}
      isEmailVerified={isEmailVerified}
      unreadNotifications={unreadNotifications}
      activeMatchesCount={activeMatchesCount}
      onLogout={handleLogout}
      onResendVerification={resendVerificationEmail}
      onRefreshVerification={refreshProfile}
    >
      {profile?.status === 'suspended' && (
        <div className="mb-6 p-4 rounded-2xl bg-[#FFF2F2] dark:bg-[#FF453A]/12 border border-[#FECACA] dark:border-[#FF453A]/30 text-sm text-[#B91C1C] dark:text-[#FF6961]">
          Your account is currently suspended by an administrator. Submitting new reports, claims,
          and messages is disabled until your account is reactivated.
        </div>
      )}
      <AnimatePresence mode="wait">
        <PageTransition pageKey={page}>
          {page === 'dashboard' && (
            <DashboardPage
              profile={profile}
              myReports={myReports}
              publicReports={publicReports}
              matches={matches}
              claims={claims}
              notifications={notifications}
              demoSeeded={demoSeeded}
              onNavigate={navigate}
              onSelectReport={handleSelectReport}
              onSelectMatch={handleStartClaimFromMatch}
              onSelectClaim={(claim) => {
                setSelectedClaimId(claim.id);
                navigate('claim-verify');
              }}
              onOpenNotification={handleOpenNotification}
              onSeedDemo={handleSeedDemo}
            />
          )}

          {page === 'report-lost' && (
            <ReportItemPage
              mode="lost"
              profile={profile}
              isEmailVerified={isEmailVerified}
              onReportCreated={refreshAllData}
              onNavigate={navigate}
            />
          )}

          {page === 'report-found' && (
            <ReportItemPage
              mode="found"
              profile={profile}
              isEmailVerified={isEmailVerified}
              onReportCreated={refreshAllData}
              onNavigate={navigate}
            />
          )}

          {page === 'search' && (
            <SearchItemsPage
              reports={publicReports}
              isAuthenticated={true}
              onSelectReport={handleSelectReport}
              onNavigate={navigate}
            />
          )}

          {page === 'item-detail' && (
            <ItemDetailsPage
              report={selectedReport}
              isAuthenticated={true}
              currentUserId={profile?.uid}
              matches={matches}
              claims={claims}
              onBack={() => navigate('search')}
              onStartClaim={handleStartClaimFromReport}
              onNavigate={navigate}
            />
          )}

          {page === 'matches' && (
            <MatchesPage
              matches={matches}
              reportsById={reportsById}
              currentUserId={profile?.uid}
              profile={profile}
              onStartClaimFromMatch={handleStartClaimFromMatch}
              onRefresh={refreshAllData}
              onNavigate={navigate}
            />
          )}

          {page === 'claim-verify' && (
            <ClaimVerificationPage
              profile={profile}
              isEmailVerified={isEmailVerified}
              claims={claims}
              draftFoundReport={draftClaimReport}
              draftMatch={draftClaimMatch}
              selectedClaimId={selectedClaimId}
              onSelectClaimId={setSelectedClaimId}
              onClearDraft={() => {
                setDraftClaimReport(null);
                setDraftClaimMatch(null);
              }}
              onRefresh={refreshAllData}
            />
          )}

          {page === 'notifications' && (
            <NotificationsPage
              notifications={notifications}
              onRefresh={refreshAllData}
              onOpenNotification={handleOpenNotification}
            />
          )}

          {page === 'my-reports' && (
            <MyReportsPage
              reports={myReports}
              matches={matches}
              claims={claims}
              onSelectReport={handleSelectReport}
              onSelectMatch={handleStartClaimFromMatch}
              onSelectClaim={(claim) => {
                setSelectedClaimId(claim.id);
                navigate('claim-verify');
              }}
              onRefresh={refreshAllData}
              onNavigate={navigate}
            />
          )}

          {page === 'admin' && (
            <AdminDashboardPage
              profile={profile}
              isAdmin={isAdmin}
              demoSeeded={demoSeeded}
              onSeedDemo={handleSeedDemo}
              onGlobalRefresh={refreshAllData}
            />
          )}

          {page === 'account' && (
            <AccountPage
              profile={profile}
              isAdmin={isAdmin}
              isEmailVerified={isEmailVerified}
              onRefreshProfile={refreshProfile}
              onLogout={handleLogout}
            />
          )}
        </PageTransition>
      </AnimatePresence>
    </AppShell>
  );
}
