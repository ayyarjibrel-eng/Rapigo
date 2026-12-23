import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { t } from '../lib/i18n';
import type { Language } from '../types';

export function OfflineIndicator({ lang }: { lang: Language }) {
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div className="bg-[#0B1B3B] text-white text-xs py-2 px-4 flex items-center justify-center gap-2 no-print">
      <WifiOff className="w-3.5 h-3.5 text-amber-300" />
      <span>{t(lang, 'offlineBanner')}</span>
    </div>
  );
}
