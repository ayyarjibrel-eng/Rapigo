import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { t } from '../lib/i18n';
import type { Language } from '../types';

export function PWAInstallButton({ lang }: { lang: Language }) {
  const { canInstall, promptInstall } = usePWAInstall();
  if (!canInstall) return null;

  return (
    <button
      type="button"
      onClick={() => {
        void promptInstall();
      }}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
    >
      <Download className="w-3.5 h-3.5" />
      <span>{t(lang, 'installApp')}</span>
    </button>
  );
}
