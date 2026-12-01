export type MainTab = 'home' | 'docs' | 'sigs' | 'settings';

interface FloatingTabbarProps {
  active: MainTab;
  onSelect: (tab: MainTab) => void;
  onQuickAdd: () => void;
}

const ITEMS: Array<{ id: MainTab | 'plus'; label: string; icon: string }> = [
  { id: 'home', label: 'Inicio', icon: 'home' },
  { id: 'docs', label: 'Documentos', icon: 'folder_open' },
  { id: 'plus', label: 'Nuevo', icon: 'add' },
  { id: 'sigs', label: 'Firmas', icon: 'signature' },
  { id: 'settings', label: 'Ajustes', icon: 'settings' },
];

export function FloatingTabbar({ active, onSelect, onQuickAdd }: FloatingTabbarProps) {
  return (
    <nav
      aria-label="Navegación principal"
      style={{
        position: 'fixed',
        left: '50%',
        bottom: 0,
        transform: 'translateX(-50%)',
        width: '100%',
        maxWidth: 520,
        zIndex: 40,
        padding: '0 14px calc(env(safe-area-inset-bottom) + 12px)',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          alignItems: 'center',
          height: 68,
          padding: '0 6px',
          borderRadius: 24,
          background: 'color-mix(in oklch, var(--sf) 88%, transparent)',
          backdropFilter: 'blur(18px) saturate(1.6)',
          WebkitBackdropFilter: 'blur(18px) saturate(1.6)',
          boxShadow: '0 0 0 1px var(--line), 0 10px 30px rgba(0,0,0,.12)',
          pointerEvents: 'auto',
        }}
      >
        {ITEMS.map((item) => {
          if (item.id === 'plus') {
            return (
              <div key="plus" style={{ display: 'grid', placeItems: 'center' }}>
                <button
                  type="button"
                  onClick={onQuickAdd}
                  aria-label="Nuevo"
                  className="tap-fab"
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 18,
                    border: 0,
                    background: 'var(--ink)',
                    color: 'var(--bg)',
                    cursor: 'pointer',
                    display: 'grid',
                    placeItems: 'center',
                    boxShadow: '0 6px 16px rgba(0,0,0,.2)',
                    transition: 'transform .15s',
                  }}
                >
                  <span className="ms" style={{ fontSize: 28 }}>
                    add
                  </span>
                </button>
              </div>
            );
          }

          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id as MainTab)}
              aria-current={isActive ? 'page' : undefined}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 3,
                height: 56,
                justifyContent: 'center',
                border: 0,
                background: 'none',
                cursor: 'pointer',
                color: isActive ? 'var(--ink)' : 'var(--ink3)',
                transition: 'color .2s',
              }}
            >
              <span
                className="ms"
                style={{
                  fontSize: 24,
                  fontVariationSettings: isActive ? "'FILL' 1" : "'FILL' 0",
                }}
              >
                {item.icon}
              </span>
              <span style={{ fontSize: 10.5, fontWeight: 550 }}>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
