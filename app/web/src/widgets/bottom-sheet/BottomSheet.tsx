import type { ReactNode } from 'react';
import { useEffect } from 'react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  zIndex?: number;
  maxHeight?: string;
  children: ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  zIndex = 80,
  maxHeight = '92dvh',
  children,
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex,
        background: 'rgba(10,10,9,.45)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        animation: 'smFade .2s',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 520,
          maxHeight,
          overflow: 'auto',
          background: 'var(--bg)',
          borderRadius: '28px 28px 0 0',
          padding: '10px 18px calc(env(safe-area-inset-bottom) + 18px)',
          animation: 'smUp .32s cubic-bezier(.2,.9,.3,1)',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div
          aria-hidden="true"
          style={{
            width: 40,
            height: 5,
            borderRadius: 99,
            background: 'var(--line2)',
            margin: '0 auto 2px',
            flex: 'none',
          }}
        />
        {children}
      </div>
    </div>
  );
}
