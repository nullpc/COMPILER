import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-12 right-3 z-40 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/95 px-3 py-1.5 text-[11px] font-medium text-amber-200 shadow-lg backdrop-blur-sm"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>Offline Mode — Browser Engine &amp; PDF export ready</span>
    </div>
  );
};
