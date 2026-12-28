/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AppProvider, useApp } from '@/contexts/AppContext';
import { AppShell } from '@/components/layout/AppShell';
import { CreateListModal } from '@/components/shopping/CreateListModal';
import { DashboardPage } from '@/pages/Dashboard/DashboardPage';
import { ShoppingListsPage } from '@/pages/ShoppingLists/ShoppingListsPage';
import { PriceHistoryPage } from '@/pages/PriceHistory/PriceHistoryPage';
import { FavoritesPage } from '@/pages/Favorites/FavoritesPage';
import { HistoryPage } from '@/pages/History/HistoryPage';
import { SettingsPage } from '@/pages/Settings/SettingsPage';

function SmartListRouter() {
  const { ready, route, setRoute, setSelectedListId } = useApp();
  const [showCreateList, setShowCreateList] = useState(false);

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8F7] dark:bg-[#0D1411] text-[#1B4332] dark:text-[#95D5B2]">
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
    <AppProvider>
      <SmartListRouter />
    </AppProvider>
  );
}
