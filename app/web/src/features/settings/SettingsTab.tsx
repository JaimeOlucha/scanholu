import type { AccountInfo, UserSettings } from '../../entities/user/model';
import { getInitials } from '../../entities/user/model';
import type { SyncState } from '../../shared/adapters/syncClient';
import { fmtDate } from '../../shared/lib/format';
import { ToggleSwitch } from '../../widgets/toast/Toast';

interface SettingsTabProps {
  account: AccountInfo;
  settings: UserSettings;
  onPatchSettings: (patch: Partial<UserSettings>) => void;
  onOpenAccount: () => void;
  onSignOut: () => void;
  bioAvailable: boolean;
  onTogglePin: () => void;
  onToggleBio: () => void;
  storageLabel: string;
  syncState: SyncState;
  isLocalMode: boolean;
  onSyncNow: () => void;
  showInstall: boolean;
  onInstall: () => void;
  onAskClear: () => void;
}

export function SettingsTab({
  account,
  settings,
  onPatchSettings,
  onOpenAccount,
  onSignOut,
  bioAvailable,
  onTogglePin,
  onToggleBio,
  storageLabel,
  syncState,
  isLocalMode,
  onSyncNow,
  showInstall,
  onInstall,
  onAskClear,
}: SettingsTabProps) {
  const displayName = settings.name || account.username || 'Usuario';
  const syncLabel = isLocalMode
    ? 'Modo local (sin servidor)'
    : {
        syncing: 'Sincronizando…',
        offline: 'Sin conexión · se subirá al volver',
        synced: 'Sincronizado',
        idle: 'Conectado',
        local: 'Modo local',
      }[syncState];
  const syncIcon =
    { syncing: 'sync', offline: 'cloud_off', synced: 'cloud_done', idle: 'cloud', local: 'smartphone' }[
      syncState
    ] || 'cloud';
  const syncColor =
    syncState === 'offline' ? 'var(--bad)' : syncState === 'syncing' ? 'var(--ac)' : 'var(--ok)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, animation: 'smRise .35s ease' }}>
      <h1
        style={{
          margin: '6px 0 0',
          fontFamily: 'var(--font-serif)',
          fontWeight: 400,
          fontSize: 40,
          letterSpacing: '-0.02em',
          lineHeight: 1,
        }}
      >
        Ajustes
      </h1>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: '.06em',
            textTransform: 'uppercase',
            color: 'var(--ink3)',
            padding: '0 4px',
          }}
        >
          Usuario
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--sf)',
            border: '1px solid var(--line)',
            borderRadius: 18,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '14px 16px',
              borderBottom: '1px solid var(--line)',
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: 'oklch(0.52 0.15 264)',
                color: '#fff',
                display: 'grid',
                placeItems: 'center',
                fontSize: 16,
                fontWeight: 600,
                flex: 'none',
              }}
            >
              {getInitials(displayName)}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 15.5,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {displayName}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink3)', marginTop: 2 }}>
                @{account.username}
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenAccount}
              style={{
                height: 36,
                padding: '0 14px',
                borderRadius: 11,
                border: 0,
                background: 'var(--sf2)',
                cursor: 'pointer',
                fontSize: 13.5,
                fontWeight: 550,
              }}
            >
              Cuenta
            </button>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '14px 16px',
              border: 0,
              background: 'transparent',
              cursor: 'pointer',
              textAlign: 'left',
              width: '100%',
            }}
          >
            <span className="ms" style={{ fontSize: 22, color: 'var(--bad)' }}>
              logout
            </span>
            <div style={{ flex: 1, fontSize: 15, color: 'var(--bad)' }}>Cerrar sesión</div>
          </button>
        </div>
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: '.06em',
            textTransform: 'uppercase',
            color: 'var(--ink3)',
            padding: '0 4px',
          }}
        >
          Tus datos
        </div>
        <div style={{ fontSize: 13, color: 'var(--ink2)', padding: '0 4px 4px', lineHeight: 1.45 }}>
          Rellenan automáticamente plantillas, sellos y textos rápidos.
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--sf)',
            border: '1px solid var(--line)',
            borderRadius: 18,
            overflow: 'hidden',
          }}
        >
          {(
            [
              { key: 'name', label: 'Nombre', placeholder: 'Nombre y apellidos', auto: 'name' },
              { key: 'dni', label: 'DNI / NIF', placeholder: '00000000X', auto: 'off' },
              { key: 'city', label: 'Ciudad', placeholder: 'Castellón', auto: 'address-level2' },
              { key: 'company', label: 'Empresa', placeholder: 'Opcional', auto: 'organization' },
            ] as const
          ).map((f, idx) => (
            <label
              key={f.key}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '0 16px',
                height: 54,
                borderBottom: idx < 3 ? '1px solid var(--line)' : 0,
              }}
            >
              <span style={{ width: 92, fontSize: 14, color: 'var(--ink2)' }}>{f.label}</span>
              <input
                value={settings[f.key]}
                onChange={(e) =>
                  onPatchSettings({
                    [f.key]: f.key === 'dni' ? e.target.value.toUpperCase() : e.target.value,
                  })
                }
                placeholder={f.placeholder}
                autoComplete={f.auto}
                style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', fontSize: 15 }}
              />
            </label>
          ))}
        </div>
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: '.06em',
            textTransform: 'uppercase',
            color: 'var(--ink3)',
            padding: '0 4px',
          }}
        >
          Apariencia
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            background: 'var(--sf)',
            border: '1px solid var(--line)',
            borderRadius: 18,
            padding: '14px 16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ fontSize: 15 }}>Tema</span>
            <div style={{ display: 'flex', padding: 3, borderRadius: 12, background: 'var(--sf2)', gap: 2 }}>
              {(
                [
                  { id: 'system', label: 'Auto', icon: 'contrast' },
                  { id: 'light', label: 'Claro', icon: 'light_mode' },
                  { id: 'dark', label: 'Oscuro', icon: 'dark_mode' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onPatchSettings({ theme: t.id })}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    height: 32,
                    padding: '0 10px',
                    borderRadius: 9,
                    border: 0,
                    background: settings.theme === t.id ? 'var(--sf)' : 'transparent',
                    color: settings.theme === t.id ? 'var(--ink)' : 'var(--ink2)',
                    boxShadow: settings.theme === t.id ? '0 1px 3px rgba(0,0,0,.12)' : 'none',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 500,
                  }}
                >
                  <span className="ms" style={{ fontSize: 16 }}>
                    {t.icon}
                  </span>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ height: 1, background: 'var(--line)' }} />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: 15 }}>Formato de fecha</span>
            <div style={{ display: 'flex', padding: 3, borderRadius: 12, background: 'var(--sf2)', gap: 2 }}>
              {(['short', 'long'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => onPatchSettings({ dateFmt: fmt })}
                  style={{
                    height: 32,
                    padding: '0 10px',
                    borderRadius: 9,
                    border: 0,
                    background: settings.dateFmt === fmt ? 'var(--sf)' : 'transparent',
                    color: settings.dateFmt === fmt ? 'var(--ink)' : 'var(--ink2)',
                    boxShadow: settings.dateFmt === fmt ? '0 1px 3px rgba(0,0,0,.12)' : 'none',
                    cursor: 'pointer',
                    fontSize: 12.5,
                    fontWeight: 500,
                  }}
                >
                  {fmtDate(new Date(), fmt)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: '.06em',
            textTransform: 'uppercase',
            color: 'var(--ink3)',
            padding: '0 4px',
          }}
        >
          Seguridad
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--sf)',
            border: '1px solid var(--line)',
            borderRadius: 18,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '14px 16px',
              borderBottom: bioAvailable ? '1px solid var(--line)' : 0,
            }}
          >
            <span className="ms" style={{ fontSize: 22, color: 'var(--ink2)' }}>
              lock
            </span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15 }}>Bloqueo con PIN</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink3)', marginTop: 2 }}>
                Protege tus firmas y documentos
              </div>
            </div>
            <ToggleSwitch
              checked={Boolean(settings.pinHash)}
              onToggle={onTogglePin}
              ariaLabel="Bloqueo con PIN"
            />
          </div>
          {bioAvailable && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '14px 16px',
                opacity: settings.pinHash ? 1 : 0.45,
              }}
            >
              <span className="ms" style={{ fontSize: 22, color: 'var(--ink2)' }}>
                fingerprint
              </span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15 }}>Face ID / huella</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink3)', marginTop: 2 }}>
                  Desbloquea sin teclear el PIN
                </div>
              </div>
              <ToggleSwitch
                checked={Boolean(settings.bioId)}
                onToggle={onToggleBio}
                ariaLabel="Face ID o huella"
              />
            </div>
          )}
        </div>
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: '.06em',
            textTransform: 'uppercase',
            color: 'var(--ink3)',
            padding: '0 4px',
          }}
        >
          Datos
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--sf)',
            border: '1px solid var(--line)',
            borderRadius: 18,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '14px 16px',
              borderBottom: '1px solid var(--line)',
            }}
          >
            <span className="ms" style={{ fontSize: 22, color: 'var(--ink2)' }}>
              smartphone
            </span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15 }}>Copia en este dispositivo</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink3)', marginTop: 2 }}>{storageLabel}</div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '14px 16px',
              borderBottom: '1px solid var(--line)',
            }}
          >
            <span
              className={`ms ${syncState === 'syncing' ? 'spin-functional' : ''}`}
              style={{
                fontSize: 22,
                color: syncColor,
                animation: syncState === 'syncing' ? 'smSpin 1s linear infinite' : 'none',
              }}
            >
              {syncIcon}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15 }}>Nube · {syncLabel}</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink3)', marginTop: 2 }}>
                Accede desde cualquier móvil con tu usuario
              </div>
            </div>
            <button
              type="button"
              onClick={onSyncNow}
              style={{
                height: 34,
                padding: '0 12px',
                borderRadius: 10,
                border: 0,
                background: 'var(--sf2)',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 550,
              }}
            >
              Ahora
            </button>
          </div>

          {showInstall && (
            <button
              type="button"
              onClick={onInstall}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '14px 16px',
                border: 0,
                borderBottom: '1px solid var(--line)',
                background: 'transparent',
                cursor: 'pointer',
                textAlign: 'left',
                width: '100%',
              }}
            >
              <span className="ms" style={{ fontSize: 22, color: 'var(--ac)' }}>
                install_mobile
              </span>
              <div style={{ flex: 1, fontSize: 15, color: 'var(--ac)', fontWeight: 500 }}>
                Instalar Scanholu en el móvil
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={onAskClear}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '14px 16px',
              border: 0,
              background: 'transparent',
              cursor: 'pointer',
              textAlign: 'left',
              width: '100%',
            }}
          >
            <span className="ms" style={{ fontSize: 22, color: 'var(--bad)' }}>
              delete_forever
            </span>
            <div style={{ flex: 1, fontSize: 15, color: 'var(--bad)' }}>Borrar todos los datos</div>
          </button>
        </div>
      </section>

      <footer style={{ fontSize: 12, color: 'var(--ink3)', textAlign: 'center', lineHeight: 1.7 }}>
        <div>Scanholu 1.0 · Funciona sin conexión</div>
        <div>Para instalarla en iPhone: Compartir → Añadir a pantalla de inicio</div>
        <div style={{ marginTop: 4 }}>
          Hecha por{' '}
          <a href="https://holu.es" target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600 }}>
            holu
          </a>{' '}
          con ♥ en Castellón
        </div>
      </footer>
    </div>
  );
}
