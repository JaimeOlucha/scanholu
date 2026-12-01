export interface ToastMessage {
  text: string;
  action?: { label: string; run: () => void };
}

export function Toast({
  toast,
  onAction,
}: {
  toast: ToastMessage | null;
  onAction: () => void;
}) {
  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        left: '50%',
        top: 'calc(env(safe-area-inset-top) + 14px)',
        transform: 'translateX(-50%)',
        zIndex: 300,
        maxWidth: 'calc(100% - 32px)',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '8px 8px 8px 18px',
        minHeight: 46,
        borderRadius: 16,
        background: '#161615',
        color: '#F5F4F0',
        fontSize: 14,
        fontWeight: 500,
        boxShadow: '0 10px 30px rgba(0,0,0,.25)',
        animation: 'smRise .25s',
      }}
    >
      <span style={{ padding: '4px 0' }}>{toast.text}</span>
      {toast.action && (
        <button
          type="button"
          onClick={onAction}
          style={{
            height: 32,
            padding: '0 12px',
            borderRadius: 10,
            border: 0,
            background: 'rgba(255,255,255,.14)',
            color: '#F5F4F0',
            cursor: 'pointer',
            fontSize: 13,
            fontWeight: 600,
            flex: 'none',
          }}
        >
          {toast.action.label}
        </button>
      )}
      <span style={{ width: 6 }} />
    </div>
  );
}

export function BusyOverlay({ label }: { label: string | null }) {
  if (!label) return null;
  return (
    <div
      role="alert"
      aria-busy="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 150,
        background: 'rgba(10,10,9,.35)',
        display: 'grid',
        placeItems: 'center',
        animation: 'smFade .2s',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          padding: '16px 22px',
          borderRadius: 20,
          background: 'var(--sf)',
          boxShadow: '0 20px 50px rgba(0,0,0,.25)',
        }}
      >
        <span
          className="spin-functional"
          style={{
            width: 22,
            height: 22,
            borderRadius: '50%',
            border: '2.5px solid var(--line2)',
            borderTopColor: 'var(--ac)',
            animation: 'smSpin .8s linear infinite',
          }}
        />
        <span style={{ fontSize: 14.5, fontWeight: 500 }}>{label}</span>
      </div>
    </div>
  );
}

export function ToggleSwitch({
  checked,
  onToggle,
  ariaLabel,
  compact,
}: {
  checked: boolean;
  onToggle: () => void;
  ariaLabel: string;
  compact?: boolean;
}) {
  const w = compact ? 40 : 50;
  const h = compact ? 24 : 30;
  const knob = compact ? 18 : 24;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onToggle}
      style={{
        position: 'relative',
        width: w,
        height: h,
        borderRadius: 99,
        border: 0,
        background: checked ? 'var(--ac)' : 'var(--sf3)',
        cursor: 'pointer',
        transition: 'background .2s',
        flex: 'none',
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: 3,
          left: checked ? w - knob - 3 : 3,
          width: knob,
          height: knob,
          borderRadius: '50%',
          background: '#fff',
          boxShadow: '0 1px 3px rgba(0,0,0,.25)',
          transition: 'left .2s',
        }}
      />
    </button>
  );
}
