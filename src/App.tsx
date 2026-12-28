/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { AppProvider, useApp } from '@/contexts/AppContext';
import { PWAProvider } from '@/contexts/PWAContext';
import { AppShell } from '@/components/layout/AppShell';
import { CreateListModal } from '@/components/shopping/CreateListModal';
import { DashboardPage } from '@/pages/Dashboard/DashboardPage';
import { ShoppingListsPage } from '@/pages/ShoppingLists/ShoppingListsPage';
import { PriceHistoryPage } from '@/pages/PriceHistory/PriceHistoryPage';
import { FavoritesPage } from '@/pages/Favorites/FavoritesPage';
import { HistoryPage } from '@/pages/History/HistoryPage';
import { SettingsPage } from '@/pages/Settings/SettingsPage';
import type { NavRoute } from '@/types';

const VALID_SHORTCUT_ROUTES = new Set<NavRoute>([
  'dashboard',
  'lists',
  'prices',
  'favorites',
  'history',
  'settings',
]);

function SmartListRouter() {
  const { ready, route, setRoute, setSelectedListId } = useApp();
  const [showCreateList, setShowCreateList] = useState(false);

  // Handle Web App Manifest shortcut query parameters once after local DB is ready
  useEffect(() => {
    if (!ready || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const targetRoute = params.get('route') as NavRoute | null;
    const action = params.get('action');

    let handled = false;
    if (targetRoute && VALID_SHORTCUT_ROUTES.has(targetRoute)) {
      setRoute(targetRoute);
      handled = true;
    }
    if (action === 'new-list') {
      setRoute('lists');
      setShowCreateList(true);
      handled = true;
    }

    if (handled) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [ready, setRoute]);

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F9F7] dark:bg-[#0D1411] text-[#123C32] dark:text-[#95D5B2]">
        <div className="text-center space-y-2">
          <p className="font-display text-xl font-bold tracking-tight">Smart List</p>
          <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">
            A preparar base de dados local...
          </p>
        </div>
      </div>
    );
  }

  return (
    <AppShell onQuickCreateList={() => setShowCreateList(true)}>
      {route === 'dashboard' && <DashboardPage onCreateList={() => setShowCreateList(true)} />}
      {route === 'lists' && <ShoppingListsPage onCreateList={() => setShowCreateList(true)} />}
      {route === 'prices' && <PriceHistoryPage />}
      {route === 'favorites' && <FavoritesPage />}
      {route === 'history' && <HistoryPage />}
      {route === 'settings' && <SettingsPage />}

      <CreateListModal
        open={showCreateList}
        onClose={() => setShowCreateList(false)}
        onCreated={(id) => {
          setSelectedListId(id);
          setRoute('lists');
        }}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <PWAProvider>
      <AppProvider>
        <SmartListRouter />
      </AppProvider>
    </PWAProvider>
  );
}
