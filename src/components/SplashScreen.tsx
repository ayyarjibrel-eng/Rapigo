import { useEffect, useState } from 'react';
import { RAPIGO_ASSETS } from '../lib/assets';

interface SplashScreenProps {
  onDone: () => void;
}

export function SplashScreen({ onDone }: SplashScreenProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const t1 = window.setTimeout(() => setExiting(true), 650);
    const t2 = window.setTimeout(onDone, 980);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onDone]);

  return (
    <div
      onClick={onDone}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B1B3B] text-white transition-opacity duration-300 cursor-pointer ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      aria-label="RapiGo loading"
    >
      <div className="w-20 h-20 rounded-2xl overflow-hidden shadow-2xl shadow-blue-900/50 mb-5 bg-[#0B1B3B]">
        <img
          src={RAPIGO_ASSETS.logo}
          alt="RapiGo"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      </div>
      <h1 className="font-display text-4xl font-bold tracking-tight text-white">RapiGo</h1>
      <p className="mt-2 text-sm text-blue-200 tracking-wide">Your Ride, Your Way</p>
      <p className="mt-8 text-xs text-slate-400">Supaul, Bihar · Founded by Ayyar Jibrel</p>
    </div>
  );
}
