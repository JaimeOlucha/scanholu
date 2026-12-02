import { useEffect, useState } from 'react';
import type { AccountInfo, UserSettings } from '../../entities/user/model';
import { getInitials } from '../../entities/user/model';
import { generateSalt, hashPin } from '../../shared/lib/crypto';
import { BottomSheet } from '../../widgets/bottom-sheet/BottomSheet';

export function BootScreen() {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 195,
        background: 'var(--bg)',
        display: 'grid',
        placeItems: 'center',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
        <div
          style={{
            width: 60,
            height: 60,
            borderRadius: 18,
            background: 'var(--hero)',
            color: 'var(--heroInk)',
            display: 'grid',
            placeItems: 'center',
            fontFamily: 'var(--font-serif)',
            fontStyle: 'italic',
            fontSize: 40,
            lineHeight: 1,
          }}
        >
          S
        </div>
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
      </div>
    </div>
  );
}

interface AuthScreenProps {
  allowRegistration: boolean;
  requireInviteCode: boolean;
  onAuth: (
    mode: 'login' | 'signup',
    username: string,
    password: string,
    name: string,
    inviteCode?: string,
  ) => Promise<void>;
}

export function AuthScreen({ allowRegistration, requireInviteCode, onAuth }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const effectiveMode = allowRegistration ? mode : 'login';

  const submit = async () => {
    const u = username.trim();
    if (!u) return setErr('Escribe tu usuario');
    if (!u.includes('@') && !/^[a-zA-Z0-9._-]{3,32}$/.test(u)) {
      return setErr('Usuario: mínimo 3 caracteres (letras, números, punto o guion)');
    }
    if (password.length < 6) return setErr('La contraseña debe tener al menos 6 caracteres');
    if (effectiveMode === 'signup' && requireInviteCode && !inviteCode.trim()) {
      return setErr('Introduce el código de invitación');
    }
    setBusy(true);
    setErr('');
    try {
      await onAuth(effectiveMode, u, password, name.trim(), inviteCode.trim());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo iniciar sesión');
      setBusy(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 190, background: 'var(--bg)', overflow: 'auto' }}>
      <div
        style={{
          minHeight: '100%',
          maxWidth: 420,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 28,
          padding: 'calc(env(safe-area-inset-top) + 36px) 24px calc(env(safe-area-inset-bottom) + 28px)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 17,
              background: 'var(--hero)',
              color: 'var(--heroInk)',
              display: 'grid',
              placeItems: 'center',
              fontFamily: 'var(--font-serif)',
              fontStyle: 'italic',
              fontSize: 38,
              lineHeight: 1,
            }}
          >
            S
          </div>
          <h1
            style={{
              margin: 0,
              fontFamily: 'var(--font-serif)',
              fontWeight: 400,
              fontSize: 44,
              letterSpacing: '-0.02em',
              lineHeight: 1,
            }}
          >
            Scanholu
          </h1>
          <div style={{ fontSize: 15, color: 'var(--ink2)', lineHeight: 1.45, textWrap: 'pretty' }}>
            Firma, escanea y accede a tus documentos desde cualquier móvil con tu usuario.
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {allowRegistration && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                padding: 3,
                borderRadius: 14,
                background: 'var(--sf2)',
                gap: 2,
              }}
            >
              {(
                [
                  { id: 'login', label: 'Iniciar sesión' },
                  { id: 'signup', label: 'Crear cuenta' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setMode(t.id);
                    setErr('');
                  }}
                  style={{
                    height: 42,
                    borderRadius: 11,
                    border: 0,
                    background: effectiveMode === t.id ? 'var(--sf)' : 'transparent',
                    color: effectiveMode === t.id ? 'var(--ink)' : 'var(--ink2)',
                    boxShadow: effectiveMode === t.id ? '0 1px 3px rgba(0,0,0,.12)' : 'none',
                    cursor: 'pointer',
                    fontSize: 14,
                    fontWeight: 550,
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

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
            {effectiveMode === 'signup' && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  height: 56,
                  padding: '0 16px',
                  borderBottom: '1px solid var(--line)',
                }}
              >
                <span className="ms" style={{ fontSize: 21, color: 'var(--ink3)' }}>
                  badge
                </span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nombre y apellidos"
                  autoComplete="name"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    border: 0,
                    background: 'transparent',
                    fontSize: 16,
                  }}
                />
              </label>
            )}
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                height: 56,
                padding: '0 16px',
                borderBottom: '1px solid var(--line)',
              }}
            >
              <span className="ms" style={{ fontSize: 21, color: 'var(--ink3)' }}>
                person
              </span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && void submit()}
                placeholder="Usuario"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', fontSize: 16 }}
              />
            </label>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                height: 56,
                padding: '0 8px 0 16px',
                borderBottom:
                  effectiveMode === 'signup' && requireInviteCode ? '1px solid var(--line)' : 0,
              }}
            >
              <span className="ms" style={{ fontSize: 21, color: 'var(--ink3)' }}>
                lock
              </span>
              <input
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void submit()}
                placeholder="Contraseña"
                autoComplete={effectiveMode === 'signup' ? 'new-password' : 'current-password'}
                style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', fontSize: 16 }}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label="Mostrar contraseña"
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  border: 0,
                  background: 'transparent',
                  cursor: 'pointer',
                  color: 'var(--ink3)',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <span className="ms" style={{ fontSize: 20 }}>
                  {showPw ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </label>
            {effectiveMode === 'signup' && requireInviteCode && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  height: 56,
                  padding: '0 16px',
                }}
              >
                <span className="ms" style={{ fontSize: 21, color: 'var(--ink3)' }}>
                  key
                </span>
                <input
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void submit()}
                  placeholder="Código de invitación"
                  autoComplete="off"
                  style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', fontSize: 16 }}
                />
              </label>
            )}
          </div>

          {err && (
            <div
              role="alert"
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'flex-start',
                padding: '10px 12px',
                borderRadius: 12,
                background: 'color-mix(in oklch, var(--bad) 12%, transparent)',
                color: 'var(--bad)',
                fontSize: 13.5,
                lineHeight: 1.4,
              }}
            >
              <span className="ms" style={{ fontSize: 18 }}>
                error
              </span>
              {err}
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void submit()}
            className="tap-cta"
            style={{
              height: 56,
              borderRadius: 17,
              border: 0,
              background: 'var(--ink)',
              color: 'var(--bg)',
              cursor: 'pointer',
              fontSize: 16,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
            }}
          >
            {busy ? (
              <span
                className="spin-functional"
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: '50%',
                  border: '2.5px solid rgba(127,127,127,.4)',
                  borderTopColor: 'currentColor',
                  animation: 'smSpin .8s linear infinite',
                }}
              />
            ) : effectiveMode === 'signup' ? (
              'Crear cuenta'
            ) : (
              'Entrar'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'] as const;

export function LockScreen({
  account,
  settings,
  onUnlock,
  onBioUnlock,
  onSignOut,
}: {
  account: AccountInfo;
  settings: UserSettings;
  onUnlock: () => void;
  onBioUnlock: () => Promise<void>;
  onSignOut: () => void;
}) {
  const [entry, setEntry] = useState('');
  const [errCount, setErrCount] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  const displayName = settings.name || account.username || 'Usuario';

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = window.setInterval(() => setCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [cooldownSec]);

  const press = async (k: string) => {
    if (cooldownSec > 0 && k !== 'bio') return;
    if (k === 'bio') {
      if (settings.bioId) await onBioUnlock();
      return;
    }
    if (k === 'del') return setEntry((v) => v.slice(0, -1));
    if (entry.length >= 4) return;
    const next = entry + k;
    setEntry(next);
    if (next.length === 4 && settings.pinHash && settings.pinSalt) {
      const h = await hashPin(next, settings.pinSalt);
      if (h === settings.pinHash) {
        setTimeout(() => {
          setEntry('');
          setErrCount(0);
          onUnlock();
        }, 120);
      } else {
        setTimeout(() => {
          setEntry('');
          setErrCount((c) => {
            const nextErr = c + 1;
            if (nextErr >= 5) setCooldownSec(30);
            return nextErr;
          });
        }, 180);
      }
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) void press(e.key);
      else if (e.key === 'Backspace') void press('del');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        background: 'var(--bg)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 28,
        padding: 24,
      }}
    >
      <div
        style={{
          width: 60,
          height: 60,
          borderRadius: 18,
          background: 'var(--hero)',
          color: 'var(--heroInk)',
          display: 'grid',
          placeItems: 'center',
          fontFamily: 'var(--font-serif)',
          fontStyle: 'italic',
          fontSize: 40,
          lineHeight: 1,
        }}
      >
        S
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
        <div style={{ fontSize: 19, fontWeight: 600 }}>{displayName}</div>
        <div style={{ fontSize: 15, color: cooldownSec > 0 ? 'var(--bad)' : 'var(--ink2)' }}>
          {cooldownSec > 0
            ? `Demasiados intentos · espera ${cooldownSec} s`
            : errCount > 0
              ? 'PIN incorrecto'
              : 'Introduce tu PIN'}
        </div>
      </div>
      <div
        style={{
          display: 'flex',
          gap: 18,
          animation: errCount ? `smShake${errCount % 2} .4s` : 'none',
        }}
      >
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            style={{
              width: 14,
              height: 14,
              borderRadius: '50%',
              border: '1.5px solid var(--ink)',
              background: i < entry.length ? 'var(--ink)' : 'transparent',
              transition: 'background .15s',
            }}
          />
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 78px)', gap: '14px 24px' }}>
        {KEYS.map((k) => {
          if (k === 'bio') {
            if (!settings.bioId) return <div key={k} />;
            return (
              <button
                key={k}
                type="button"
                onClick={() => void press(k)}
                aria-label="Biometría"
                style={{
                  width: 78,
                  height: 78,
                  borderRadius: '50%',
                  border: 0,
                  background: 'transparent',
                  cursor: 'pointer',
                  display: 'grid',
                  placeItems: 'center',
                  color: 'var(--ac)',
                }}
              >
                <span className="ms" style={{ fontSize: 32 }}>
                  fingerprint
                </span>
              </button>
            );
          }
          if (k === 'del') {
            return (
              <button
                key={k}
                type="button"
                onClick={() => void press(k)}
                aria-label="Borrar"
                style={{
                  width: 78,
                  height: 78,
                  borderRadius: '50%',
                  border: 0,
                  background: 'transparent',
                  cursor: 'pointer',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <span className="ms" style={{ fontSize: 26 }}>
                  backspace
                </span>
              </button>
            );
          }
          return (
            <button
              key={k}
              type="button"
              onClick={() => void press(k)}
              className="tap-key"
              style={{
                width: 78,
                height: 78,
                borderRadius: '50%',
                border: 0,
                background: 'var(--sf)',
                cursor: 'pointer',
                fontSize: 28,
                fontWeight: 400,
                boxShadow: 'var(--shadow)',
              }}
            >
              {k}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={onSignOut}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          height: 40,
          padding: '0 14px',
          borderRadius: 99,
          border: 0,
          background: 'transparent',
          cursor: 'pointer',
          fontSize: 14,
          color: 'var(--ac)',
          fontWeight: 500,
        }}
      >
        <span className="ms" style={{ fontSize: 19 }}>
          logout
        </span>
        ¿Olvidaste el PIN? Cerrar sesión ({getInitials(displayName)})
      </button>
    </div>
  );
}

export function PinSetupSheet({
  open,
  onClose,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (pinHash: string, pinSalt: string) => void;
}) {
  const [step, setStep] = useState<'new' | 'confirm'>('new');
  const [first, setFirst] = useState('');
  const [entry, setEntry] = useState('');
  const [err, setErr] = useState(false);

  const resetAndClose = () => {
    setStep('new');
    setFirst('');
    setEntry('');
    setErr(false);
    onClose();
  };

  const tap = async (k: string) => {
    if (k === 'del') return setEntry((v) => v.slice(0, -1));
    if (k === 'bio' || entry.length >= 4) return;
    const next = entry + k;
    setEntry(next);
    setErr(false);
    if (next.length < 4) return;
    setTimeout(async () => {
      if (step === 'new') {
        setFirst(next);
        setStep('confirm');
        setEntry('');
        return;
      }
      if (next === first) {
        const salt = generateSalt();
        const hash = await hashPin(next, salt);
        onSave(hash, salt);
        resetAndClose();
      } else {
        setStep('new');
        setFirst('');
        setEntry('');
        setErr(true);
      }
    }, 140);
  };

  return (
    <BottomSheet open={open} onClose={resetAndClose}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>
            {step === 'new' ? 'Crea un PIN de 4 dígitos' : 'Repite el PIN'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--ink2)', maxWidth: 280 }}>
            {err
              ? 'Los PIN no coinciden. Inténtalo de nuevo.'
              : 'Se pedirá al abrir la app y tras 1 minuto en segundo plano.'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 16 }}>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              style={{
                width: 14,
                height: 14,
                borderRadius: '50%',
                border: '1.5px solid var(--ink)',
                background: i < entry.length ? 'var(--ink)' : 'transparent',
                transition: 'background .15s',
              }}
            />
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 76px)', gap: '12px 22px' }}>
          {KEYS.map((k) => {
            if (k === 'bio') return <div key={k} />;
            if (k === 'del') {
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => void tap(k)}
                  aria-label="Borrar"
                  style={{
                    width: 76,
                    height: 76,
                    borderRadius: '50%',
                    border: 0,
                    background: 'transparent',
                    cursor: 'pointer',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <span className="ms" style={{ fontSize: 26 }}>
                    backspace
                  </span>
                </button>
              );
            }
            return (
              <button
                key={k}
                type="button"
                onClick={() => void tap(k)}
                className="tap-key"
                style={{
                  width: 76,
                  height: 76,
                  borderRadius: '50%',
                  border: 0,
                  background: 'var(--sf)',
                  cursor: 'pointer',
                  fontSize: 28,
                }}
              >
                {k}
              </button>
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
}
