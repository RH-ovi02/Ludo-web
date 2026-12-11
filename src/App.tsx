/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthModal } from './components/AuthModal';
import { UserShell, type UserTab } from './components/user/UserShell';
import { ArenaView } from './components/user/ArenaView';
import { MyMatchesView } from './components/user/MyMatchesView';
import { WalletView } from './components/user/WalletView';
import { NotificationsView } from './components/user/NotificationsView';
import { RulesSupportView } from './components/user/RulesSupportView';
import { ProfileView } from './components/user/ProfileView';
import { AdminShell, type AdminTab } from './components/admin/AdminShell';
import {
  subscribeMatches,
  subscribeUserJoinedMatches,
} from './lib/firestoreService';
import type { TournamentMatch, UserJoinedMatch } from './types';

function parseRoute(pathname: string): { isAdminRoute: boolean; userTab: UserTab; adminTab: AdminTab } {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean.startsWith('/admin')) {
    const sub = clean.slice('/admin'.length).replace(/^\//, '');
    const validAdmin: AdminTab[] = [
      'dashboard',
      'matches',
      'deposits',
      'withdrawals',
      'users',
      'settings',
      'audit',
    ];
    const adminTab = validAdmin.includes(sub as AdminTab) ? (sub as AdminTab) : 'dashboard';
    return { isAdminRoute: true, userTab: 'arena', adminTab };
  }
  const sub = clean.replace(/^\//, '');
  const validUser: UserTab[] = [
    'arena',
    'matches',
    'wallet',
    'notifications',
    'rules',
    'profile',
  ];
  const userTab = validUser.includes(sub as UserTab) ? (sub as UserTab) : 'arena';
  return { isAdminRoute: false, userTab, adminTab: 'dashboard' };
}

function AppContent() {
  const { firebaseUser } = useAuth();
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));
  const [matches, setMatches] = useState<TournamentMatch[]>([]);
  const [joinedMatches, setJoinedMatches] = useState<UserJoinedMatch[]>([]);

  useEffect(() => {
    const onPopState = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const unsub = subscribeMatches(setMatches);
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      setJoinedMatches([]);
      return;
    }
    const unsub = subscribeUserJoinedMatches(firebaseUser.uid, setJoinedMatches);
    return () => unsub();
  }, [firebaseUser]);

  const navigatePath = (path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(parseRoute(path));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUserNavigate = (tab: UserTab) => {
    navigatePath(tab === 'arena' ? '/' : `/${tab}`);
  };

  const handleAdminNavigate = (tab: AdminTab) => {
    navigatePath(tab === 'dashboard' ? '/admin' : `/admin/${tab}`);
  };

  return (
    <>
      {route.isAdminRoute ? (
        <AdminShell
          activeTab={route.adminTab}
          onNavigateTab={handleAdminNavigate}
          onExitAdmin={() => navigatePath('/')}
          matches={matches}
        />
      ) : (
        <UserShell
          activeTab={route.userTab}
          onNavigate={handleUserNavigate}
          onOpenAdmin={() => navigatePath('/admin')}
        >
          {route.userTab === 'arena' && (
            <ArenaView
              matches={matches}
              joinedMatches={joinedMatches}
              onGoToWallet={() => handleUserNavigate('wallet')}
            />
          )}
          {route.userTab === 'matches' && (
            <MyMatchesView
              matches={matches}
              joinedMatches={joinedMatches}
              onGoToArena={() => handleUserNavigate('arena')}
              onGoToWallet={() => handleUserNavigate('wallet')}
            />
          )}
          {route.userTab === 'wallet' && <WalletView />}
          {route.userTab === 'notifications' && <NotificationsView />}
          {route.userTab === 'rules' && <RulesSupportView />}
          {route.userTab === 'profile' && (
            <ProfileView
              onNavigate={handleUserNavigate}
              onOpenAdmin={() => navigatePath('/admin')}
            />
          )}
        </UserShell>
      )}
      <AuthModal />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  );
}
