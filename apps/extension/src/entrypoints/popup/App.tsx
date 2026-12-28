import { useEffect, useState } from 'react';
import { storage } from 'wxt/storage';
import { HANDOFF_KEY, type HandoffRecord } from '@/lib/storage';
import { usePopupStore } from './store';
import { Header } from './components/Header';
import { ConnectionStatus } from './components/ConnectionStatus';
import { SiteToggle } from './components/SiteToggle';
import { ActiveDownloads } from './components/ActiveDownloads';
import { AddWithApp } from './components/AddWithApp';
import { Footer } from './components/Footer';
import { Loader2 } from '@/components/icons';
import { usePageLanguage } from '@/components/usePageLanguage';
import { t } from '@/lib/ui-text';

function LastHandoff() {
  const [last, setLast] = useState<HandoffRecord | null>(null);
  useEffect(() => {
    let current = true;
    const stop = storage.watch<HandoffRecord>(HANDOFF_KEY, value => {
      current = false;
      setLast(value ?? null);
    });
    void storage.getItem<HandoffRecord>(HANDOFF_KEY).then(value => {
      if (current) setLast(value ?? null);
    });
    return () => { current = false; stop(); };
  }, []);
  if (!last || Date.now() - last.time > 86400000) return null;
  return (
    <div className="px-4 py-2 text-xs text-muted-foreground" role="status">
      <div className="mb-1 flex justify-between font-medium text-foreground">
        {t('handoff.title')}
        <time>{new Date(last.time).toLocaleTimeString()}</time>
      </div>
      {t(`handoff.${last.reason}`)}
    </div>
  );
}

export default function App() {
  usePageLanguage();
  const { init, isConnecting, settings } = usePopupStore();

  useEffect(() => {
    init();
    return () => {
      usePopupStore.getState().cleanup();
    };
  }, [init]);

  const isDark =
    settings?.theme === 'dark' ||
    (settings?.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div className={isDark ? 'dark' : ''}>
      <div className="popup-root flex flex-col bg-ground text-foreground">
        <Header />

        {isConnecting && !settings ? (
          <div className="flex h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t('popup.connecting')}
          </div>
        ) : (
          <>
            <ConnectionStatus />
            <SiteToggle />
            <LastHandoff />
            <ActiveDownloads />
            <AddWithApp />
          </>
        )}

        <Footer />
      </div>
    </div>
  );
}
