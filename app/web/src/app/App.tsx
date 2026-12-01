import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type DocumentRecord,
  collectFolders,
} from '../entities/document/model';
import type { SignatureRecord } from '../entities/signature/model';
import {
  type AccountInfo,
  DEFAULT_SETTINGS,
  type UserSettings,
  getInitials,
} from '../entities/user/model';
import { AuthScreen, BootScreen, LockScreen, PinSetupSheet } from '../features/auth/AuthAndLock';
import { type CreatorDraft, DocCreatorView } from '../features/doc-creator/DocCreatorView';
import { DocDetailSheet, DocsTab } from '../features/docs/DocsTab';
import { type ScanSavePayload, ScannerView } from '../features/doc-scanner/ScannerView';
import { HomeTab } from '../features/home/HomeTab';
import { type EditorExportResult, PdfEditorView } from '../features/pdf-editor/PdfEditorView';
import { SettingsTab } from '../features/settings/SettingsTab';
import { NewSigSheet, SigsTab } from '../features/signature-vault/SigsTab';
import { localDb } from '../shared/adapters/indexeddb';
import { pdfEngine } from '../shared/adapters/pdf/pdfEngine';
import { scannerClient } from '../shared/adapters/scanner/scannerClient';
import { type SyncState, syncEngine } from '../shared/adapters/syncClient';
import { biometricAuth } from '../shared/lib/crypto';
import {
  canShareFiles,
  downloadPdf,
  fmtSize,
  relTime,
  safePdfFileName,
  sharePdf,
  uid,
} from '../shared/lib/format';
import type { TrimmedPng } from '../shared/lib/signatureCanvas';
import { BottomSheet } from '../widgets/bottom-sheet/BottomSheet';
import { FloatingTabbar, type MainTab } from '../widgets/tabbar/FloatingTabbar';
import { BusyOverlay, Toast, type ToastMessage } from '../widgets/toast/Toast';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    launchQueue?: {
      setConsumer: (
        cb: (launchParams: { files?: Array<{ getFile: () => Promise<File> }> }) => void,
      ) => void;
    };
  }
}

function readSettings(userId: string | null): UserSettings {
  if (!userId) return { ...DEFAULT_SETTINGS };
  try {
    const raw = JSON.parse(localStorage.getItem(`scanholu.settings.${userId}`) || '{}') as Partial<UserSettings>;
    return { ...DEFAULT_SETTINGS, ...raw };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function readDraft(userId: string | null): CreatorDraft | null {
  if (!userId) return null;
  try {
    return JSON.parse(localStorage.getItem(`scanholu.draft.${userId}`) || 'null') as CreatorDraft | null;
  } catch {
    return null;
  }
}

export function App({ pwaUpdate }: { pwaUpdate: (() => void) | null }) {
  const [authReady, setAuthReady] = useState(false);
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [settings, setSettings] = useState<UserSettings>({ ...DEFAULT_SETTINGS });
  const [locked, setLocked] = useState(false);
  const [tab, setTab] = useState<MainTab>('home');
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [sigs, setSigs] = useState<SignatureRecord[]>([]);
  const [draft, setDraft] = useState<CreatorDraft | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('local');
  const [bioAvailable, setBioAvailable] = useState(false);

  // Fullscreen views
  const [editorSession, setEditorSession] = useState<{
    bytes: Uint8Array;
    name: string;
    origin: 'imported' | 'scan' | 'created';
  } | null>(null);
  const [scannerMode, setScannerMode] = useState<'doc' | 'id' | null>(null);
  const [creatorOpen, setCreatorOpen] = useState<{ resume: boolean } | null>(null);

  // Modals / Sheets
  const [quickOpen, setQuickOpen] = useState(false);
  const [newSigState, setNewSigState] = useState<{
    open: boolean;
    mode: 'draw' | 'stamp';
    onCreated?: (sig: SignatureRecord) => void;
  }>({ open: false, mode: 'draw' });
  const [pinSheetOpen, setPinSheetOpen] = useState(false);
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [signOutSheetOpen, setSignOutSheetOpen] = useState(false);
  const [clearSheetOpen, setClearSheetOpen] = useState(false);
  const [activeDoc, setActiveDoc] = useState<DocumentRecord | null>(null);
  const [activeDocBusy, setActiveDocBusy] = useState(false);
  const activeDocBytesRef = useRef<Uint8Array | null>(null);

  const [resultModal, setResultModal] = useState<{
    doc: DocumentRecord;
    bytes: Uint8Array;
    canSign: boolean;
  } | null>(null);

  // Infra UI
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [sysDark, setSysDark] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [iosInstallOpen, setIosInstallOpen] = useState(false);
  const isIosSafari =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);

  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const hiddenAtRef = useRef<number | null>(null);
  const profileTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, action?: { label: string; run: () => void }) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ text, action });
    toastTimerRef.current = window.setTimeout(() => setToast(null), action ? 5500 : 2600);
  }, []);

  // Show PWA update toast when a new SW version is ready
  useEffect(() => {
    if (pwaUpdate) {
      showToast('Nueva versión de Scanholu disponible', {
        label: 'Actualizar',
        run: pwaUpdate,
      });
    }
  }, [pwaUpdate, showToast]);

  // Apply theme + dynamic theme-color meta
  useEffect(() => {
    const dark = settings.theme === 'dark' || (settings.theme === 'system' && sysDark);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#0F0F0E' : '#F5F4F0';
  }, [settings.theme, sysDark]);

  const reloadLocal = useCallback(async (ownerId: string) => {
    const [allDocs, allSigs] = await Promise.all([localDb.getAllDocs(), localDb.getAllSigs()]);
    setDocs(allDocs.filter((d) => d.owner === ownerId).sort((a, b) => b.updatedAt - a.updatedAt));
    setSigs(allSigs.filter((s) => s.owner === ownerId).sort((a, b) => a.createdAt - b.createdAt));
  }, []);

  const enterAccount = useCallback(
    async (acc: AccountInfo) => {
      const merged: UserSettings = {
        ...readSettings(acc.id),
        ...(acc.profile.name ? { name: acc.profile.name } : {}),
        ...(acc.profile.dni ? { dni: acc.profile.dni } : {}),
        ...(acc.profile.city ? { city: acc.profile.city } : {}),
        ...(acc.profile.company ? { company: acc.profile.company } : {}),
      };
      localStorage.setItem(`scanholu.settings.${acc.id}`, JSON.stringify(merged));
      setAccount(acc);
      setSettings(merged);
      setDraft(readDraft(acc.id));
      setLocked(Boolean(merged.pinHash));
      setAuthReady(true);
      await reloadLocal(acc.id);
      await syncEngine.sync();
      await reloadLocal(acc.id);
      if (merged.pinHash && merged.bioId) {
        setTimeout(() => {
          void biometricAuth.verify(merged.bioId!).then(() => setLocked(false)).catch(() => {});
        }, 300);
      }
    },
    [reloadLocal],
  );

  // Boot, PWA events, visibility auto-lock, and file_handlers (launchQueue)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMq = (e: MediaQueryListEvent) => setSysDark(e.matches);
    mq.addEventListener('change', onMq);

    setIsStandalone(
      window.matchMedia('(display-mode: standalone)').matches ||
        Boolean((navigator as Navigator & { standalone?: boolean }).standalone),
    );

    const onBip = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBip);

    const offSync = syncEngine.onState(setSyncState);
    const onOnline = () => void syncEngine.sync();
    window.addEventListener('online', onOnline);

    void biometricAuth.available().then(setBioAvailable);
    void syncEngine.init().then(async (acc) => {
      if (acc) await enterAccount(acc);
      else setAuthReady(true);
    });

    return () => {
      mq.removeEventListener('change', onMq);
      window.removeEventListener('beforeinstallprompt', onBip);
      window.removeEventListener('online', onOnline);
      offSync();
    };
  }, [enterAccount]);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
      } else {
        if (account) void syncEngine.sync().then(() => reloadLocal(account.id));
        if (settings.pinHash && hiddenAtRef.current && Date.now() - hiddenAtRef.current > 60000) {
          setLocked(true);
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [account, settings.pinHash, reloadLocal]);

  const openFile = useCallback(
    async (file?: File) => {
      if (!file) return;
      setBusy('Abriendo documento…');
      try {
        let bytes: Uint8Array;
        if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
          bytes = new Uint8Array(await file.arrayBuffer());
        } else if (/^image\//.test(file.type)) {
          const c = await scannerClient.load(file, 2400);
          bytes = await pdfEngine.fromImages([
            { dataUrl: c.toDataURL('image/jpeg', 0.9), w: c.width, h: c.height },
          ]);
        } else {
          setBusy(null);
          return showToast('Formato no compatible. Usa un PDF o una imagen.');
        }
        setBusy(null);
        setEditorSession({ bytes, name: file.name.replace(/\.[^.]+$/, ''), origin: 'imported' });
      } catch {
        setBusy(null);
        showToast('No se pudo abrir el archivo');
      }
    },
    [showToast],
  );

  // Consume PWA file_handlers (launchQueue) & URL shortcuts (?action=...)
  useEffect(() => {
    if (!account || locked) return;
    if (window.launchQueue) {
      window.launchQueue.setConsumer((params) => {
        const first = params.files?.[0];
        if (first) void first.getFile().then((f) => openFile(f));
      });
    }
    const action = new URLSearchParams(window.location.search).get('action');
    if (action) {
      window.history.replaceState({}, '', window.location.pathname);
      if (action === 'scan') setScannerMode('doc');
      else if (action === 'scan-id') setScannerMode('id');
      else if (action === 'create') setCreatorOpen({ resume: false });
      else if (action === 'sign') pdfInputRef.current?.click();
    }
  }, [account, locked, openFile]);

  const patchSettings = (patch: Partial<UserSettings>) => {
    if (!account) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    localStorage.setItem(`scanholu.settings.${account.id}`, JSON.stringify(next));
    if (['name', 'dni', 'city', 'company'].some((k) => k in patch)) {
      if (profileTimerRef.current) window.clearTimeout(profileTimerRef.current);
      profileTimerRef.current = window.setTimeout(() => {
        void syncEngine.saveProfile({
          name: next.name,
          dni: next.dni,
          city: next.city,
          company: next.company,
        });
      }, 800);
    }
  };

  const handleSaveDraft = (d: CreatorDraft | null) => {
    if (!account) return;
    setDraft(d);
    if (d) localStorage.setItem(`scanholu.draft.${account.id}`, JSON.stringify(d));
    else localStorage.removeItem(`scanholu.draft.${account.id}`);
  };

  const handleInstall = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const res = await installPrompt.userChoice.catch(() => null);
      setInstallPrompt(null);
      if (res?.outcome === 'accepted') showToast('Scanholu instalada');
      return;
    }
    if (isIosSafari) {
      setIosInstallOpen(true);
    }
  };

  const handleShareBytes = async (
    bytes: Uint8Array,
    docName: string,
    how: 'native' | 'wa' | 'mail' | 'dl',
  ) => {
    const file = safePdfFileName(docName);
    const msg = `Te envío «${docName}».`;
    if (how === 'dl') {
      downloadPdf(bytes, file);
      return showToast('Descargado');
    }
    if (how === 'native' || canShareFiles()) {
      const r = await sharePdf(bytes, file, msg);
      if (r === 'downloaded') showToast('Descargado');
      return;
    }
    downloadPdf(bytes, file);
    if (how === 'wa') window.open(`https://wa.me/?text=${encodeURIComponent(`${msg} (adjunto el PDF)`)}`, '_blank');
    if (how === 'mail') {
      window.location.href = `mailto:?subject=${encodeURIComponent(docName)}&body=${encodeURIComponent(`${msg}\n\nAdjunto el PDF.`)}`;
    }
    showToast('PDF descargado · adjúntalo en el mensaje');
  };

  const handleOpenDocSheet = async (doc: DocumentRecord) => {
    activeDocBytesRef.current = null;
    setActiveDoc(doc);
    setActiveDocBusy(true);
    try {
      activeDocBytesRef.current = await syncEngine.getDocumentBytes(doc);
    } catch {
      showToast('No se pudo cargar el archivo del documento');
    } finally {
      setActiveDocBusy(false);
    }
  };

  const handleSaveSig = async (kind: 'firma' | 'sello', customLabel: string, png: TrimmedPng) => {
    if (!account) return;
    const onCreatedCb = newSigState.onCreated;
    const same = sigs.filter((s) => s.kind === kind);
    const rec: SignatureRecord = {
      id: uid(),
      owner: account.id,
      kind,
      label: customLabel || (kind === 'sello' ? 'Sello' : `Firma ${same.length + 1}`),
      dataUrl: png.dataUrl,
      ratio: png.ratio,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      isDefault: same.length === 0,
    };
    await syncEngine.saveSignature(rec);
    await reloadLocal(account.id);
    showToast(kind === 'sello' ? 'Sello guardado' : 'Firma guardada');
    onCreatedCb?.(rec);
  };

  const handleSignOut = async () => {
    if (!account) return;
    setSignOutSheetOpen(false);
    setAccountSheetOpen(false);
    await syncEngine.sync();
    await syncEngine.signOut();
    setAccount(null);
    setDocs([]);
    setSigs([]);
    setLocked(false);
    setEditorSession(null);
    setScannerMode(null);
    setCreatorOpen(null);
    setTab('home');
  };

  const handleClearAll = async () => {
    if (!account) return;
    for (const d of docs) await syncEngine.removeDocument(d);
    for (const s of sigs) await syncEngine.removeSignature(s);
    handleSaveDraft(null);
    await reloadLocal(account.id);
    setClearSheetOpen(false);
    showToast('Datos eliminados');
  };

  if (!authReady) return <BootScreen />;

  if (!account) {
    return (
      <>
        <AuthScreen
          serverLine={
            syncEngine.isLocalMode
              ? 'Modo local · las cuentas se guardan en este dispositivo'
              : `Conectado a ${syncEngine.apiHost || 'API Scanholu'}`
          }
          onAuth={async (mode, u, pw, nm) => {
            const acc =
              mode === 'signup' ? await syncEngine.signUp(u, pw, nm) : await syncEngine.signIn(u, pw);
            await enterAccount(acc);
          }}
        />
        <Toast toast={toast} onAction={() => { const a = toast?.action; setToast(null); a?.run(); }} />
      </>
    );
  }

  if (locked && settings.pinHash) {
    return (
      <>
        <LockScreen
          account={account}
          settings={settings}
          onUnlock={() => setLocked(false)}
          onBioUnlock={async () => {
            if (!settings.bioId) return;
            try {
              await biometricAuth.verify(settings.bioId);
              setLocked(false);
            } catch {
              showToast('Usa tu PIN para desbloquear');
            }
          }}
          onSignOut={() => void handleSignOut()}
        />
        <Toast toast={toast} onAction={() => { const a = toast?.action; setToast(null); a?.run(); }} />
      </>
    );
  }

  const hr = new Date().getHours();
  const greeting = `${hr < 6 ? 'Buenas noches' : hr < 14 ? 'Buenos días' : hr < 21 ? 'Buenas tardes' : 'Buenas noches'}${settings.name ? `, ${settings.name.split(' ')[0]}` : ''}`;
  const displayName = settings.name || account.username;
  const firmas = sigs.filter((s) => s.kind === 'firma');
  const sellos = sigs.filter((s) => s.kind === 'sello');
  const defSig = firmas.find((s) => s.isDefault) ?? firmas[0];
  const inWorkspace = Boolean(editorSession || scannerMode || creatorOpen);

  return (
    <>
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          void openFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {!inWorkspace && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!dragOver) setDragOver(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setDragOver(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer?.files?.[0];
            if (f) void openFile(f);
          }}
          style={{ minHeight: '100dvh', display: 'flex', justifyContent: 'center', background: 'var(--desk)' }}
        >
          <main
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: 520,
              minHeight: '100dvh',
              background: 'var(--bg)',
              padding: 'calc(env(safe-area-inset-top) + 18px) 20px calc(env(safe-area-inset-bottom) + 112px)',
              boxShadow: '0 0 0 1px var(--line)',
            }}
          >
            {tab === 'home' && (
              <HomeTab
                greeting={greeting}
                initials={getInitials(displayName)}
                showInstall={(Boolean(installPrompt) || isIosSafari) && !isStandalone}
                onInstall={() => void handleInstall()}
                onOpenAccount={() => setAccountSheetOpen(true)}
                onSignPdf={() => pdfInputRef.current?.click()}
                onScan={() => setScannerMode('doc')}
                onCreateDoc={() => setCreatorOpen({ resume: false })}
                draftLabel={draft ? `${draft.tpl} · ${relTime(draft.at)}` : null}
                onResumeDraft={() => setCreatorOpen({ resume: true })}
                defSig={defSig}
                sigSummary={`${firmas.length} firma${firmas.length === 1 ? '' : 's'} · ${sellos.length} sello${sellos.length === 1 ? '' : 's'}`}
                onGoSigs={() => setTab('sigs')}
                onNewSig={() => setNewSigState({ open: true, mode: 'draw' })}
                recentDocs={docs.slice(0, 4)}
                onGoDocs={() => setTab('docs')}
                onOpenDoc={(d) => void handleOpenDocSheet(d)}
              />
            )}

            {tab === 'docs' && (
              <DocsTab
                docs={docs}
                onOpenDoc={(d) => void handleOpenDocSheet(d)}
                onSignPdf={() => pdfInputRef.current?.click()}
                onScan={() => setScannerMode('doc')}
              />
            )}

            {tab === 'sigs' && (
              <SigsTab
                sigs={sigs}
                onNewSig={(mode) => setNewSigState({ open: true, mode })}
                onSetDefault={async (sig) => {
                  for (const s of sigs.filter((x) => x.kind === sig.kind)) {
                    await syncEngine.saveSignature({ ...s, isDefault: s.id === sig.id });
                  }
                  await reloadLocal(account.id);
                  showToast('Predeterminada');
                }}
                onDelete={async (sig) => {
                  await syncEngine.removeSignature(sig);
                  await reloadLocal(account.id);
                  showToast('Eliminada');
                }}
              />
            )}

            {tab === 'settings' && (
              <SettingsTab
                account={account}
                settings={settings}
                onPatchSettings={patchSettings}
                onOpenAccount={() => setAccountSheetOpen(true)}
                onSignOut={() => setSignOutSheetOpen(true)}
                bioAvailable={bioAvailable}
                onTogglePin={() => {
                  if (settings.pinHash) {
                    patchSettings({ pinHash: null, pinSalt: null, bioId: null });
                    showToast('PIN desactivado');
                  } else {
                    setPinSheetOpen(true);
                  }
                }}
                onToggleBio={async () => {
                  if (settings.bioId) return patchSettings({ bioId: null });
                  if (!settings.pinHash) return showToast('Activa primero un PIN');
                  try {
                    const id = await biometricAuth.register();
                    patchSettings({ bioId: id });
                    showToast('Desbloqueo biométrico activado');
                  } catch {
                    showToast('No se pudo activar la biometría en este dispositivo');
                  }
                }}
                storageLabel={`${docs.length} documentos · ${fmtSize(docs.reduce((a, d) => a + (d.size || 0), 0))}`}
                syncState={syncState}
                isLocalMode={syncEngine.isLocalMode}
                onSyncNow={async () => {
                  await syncEngine.sync();
                  await reloadLocal(account.id);
                  showToast(
                    syncEngine.isLocalMode
                      ? 'Copia local al día'
                      : syncEngine.syncState === 'offline'
                        ? 'Sin conexión con el servidor'
                        : 'Todo sincronizado',
                  );
                }}
                showInstall={(Boolean(installPrompt) || isIosSafari) && !isStandalone}
                onInstall={() => void handleInstall()}
                onAskClear={() => setClearSheetOpen(true)}
              />
            )}

            {dragOver && (
              <div
                style={{
                  position: 'fixed',
                  inset: 12,
                  zIndex: 60,
                  border: '2px dashed var(--ac)',
                  borderRadius: 28,
                  background: 'color-mix(in oklch, var(--bg) 85%, transparent)',
                  display: 'grid',
                  placeItems: 'center',
                  pointerEvents: 'none',
                }}
              >
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: 34 }}>
                  Suelta el PDF para firmarlo
                </div>
              </div>
            )}
          </main>
        </div>
      )}

      {!inWorkspace && (
        <FloatingTabbar active={tab} onSelect={setTab} onQuickAdd={() => setQuickOpen(true)} />
      )}

      {/* Workspace: PDF Editor */}
      {editorSession && (
        <PdfEditorView
          initialBytes={editorSession.bytes}
          initialName={editorSession.name}
          origin={editorSession.origin}
          settings={settings}
          sigs={sigs}
          onClose={() => {
            const wasCreated = editorSession.origin === 'created';
            setEditorSession(null);
            if (wasCreated && draft) setCreatorOpen({ resume: true });
          }}
          onNewSig={(mode, onCreated) => setNewSigState({ open: true, mode, onCreated })}
          onBusy={setBusy}
          onToast={showToast}
          onExported={async (res: EditorExportResult) => {
            const wasCreated = editorSession.origin === 'created';
            const doc = await syncEngine.saveDocument(
              {
                owner: account.id,
                name: res.name,
                kind: res.kind,
                pages: res.pages,
                protected: res.protectedPdf,
                thumb: res.thumb,
              },
              res.bytes,
            );
            if (wasCreated) handleSaveDraft(null);
            await reloadLocal(account.id);
            setEditorSession(null);
            setTab('home');
            setResultModal({ doc, bytes: res.bytes, canSign: false });
          }}
        />
      )}

      {/* Workspace: Scanner */}
      {scannerMode && (
        <ScannerView
          initialMode={scannerMode}
          onClose={() => setScannerMode(null)}
          onBusy={setBusy}
          onToast={showToast}
          onSaved={async (payload: ScanSavePayload) => {
            const doc = await syncEngine.saveDocument(
              {
                owner: account.id,
                name: payload.name,
                kind: 'scan',
                pages: payload.pages,
                thumb: payload.thumb,
              },
              payload.bytes,
            );
            await reloadLocal(account.id);
            setScannerMode(null);
            setResultModal({ doc, bytes: payload.bytes, canSign: true });
          }}
        />
      )}

      {/* Workspace: Document Creator */}
      {creatorOpen && (
        <DocCreatorView
          settings={settings}
          sigs={sigs}
          draft={draft}
          initialResume={creatorOpen.resume}
          onSaveDraft={handleSaveDraft}
          onClose={() => setCreatorOpen(null)}
          onGoProfile={() => {
            setCreatorOpen(null);
            setTab('settings');
          }}
          onNewSig={(onCreated) => setNewSigState({ open: true, mode: 'draw', onCreated })}
          onBusy={setBusy}
          onToast={showToast}
          onBuiltPdf={async (bytes, title) => {
            setCreatorOpen(null);
            setEditorSession({ bytes, name: title, origin: 'created' });
          }}
        />
      )}

      {/* Sheet: Quick Actions (+) */}
      <BottomSheet open={quickOpen} onClose={() => setQuickOpen(false)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[
            { icon: 'signature', title: 'Firmar un PDF', sub: 'Desde archivos, descargas o fotos', bg: 'var(--hero)', color: 'var(--heroInk)', run: () => { setQuickOpen(false); pdfInputRef.current?.click(); } },
            { icon: 'document_scanner', title: 'Escanear documento', sub: 'Una o varias páginas con la cámara', bg: 'var(--acSoft)', color: 'var(--ac)', run: () => { setQuickOpen(false); setScannerMode('doc'); } },
            { icon: 'badge', title: 'Escanear carné / DNI', sub: 'Ambas caras en una hoja · modo AEPD', bg: 'var(--acSoft)', color: 'var(--ac)', run: () => { setQuickOpen(false); setScannerMode('id'); } },
            { icon: 'edit_document', title: 'Crear documento', sub: 'Justificante, autorización, recibo…', bg: 'var(--sf2)', color: 'var(--ink)', run: () => { setQuickOpen(false); setCreatorOpen({ resume: false }); } },
          ].map((a) => (
            <button
              key={a.title}
              type="button"
              onClick={a.run}
              style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 14, borderRadius: 18, border: 0, background: 'var(--sf)', cursor: 'pointer', textAlign: 'left' }}
            >
              <div style={{ width: 46, height: 46, borderRadius: 14, background: a.bg, color: a.color, display: 'grid', placeItems: 'center' }}>
                <span className="ms" style={{ fontSize: 24 }}>{a.icon}</span>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15.5, fontWeight: 600 }}>{a.title}</div>
                <div style={{ fontSize: 13, color: 'var(--ink2)' }}>{a.sub}</div>
              </div>
            </button>
          ))}
        </div>
      </BottomSheet>

      {/* Sheet: Result PDF ready */}
      <BottomSheet open={Boolean(resultModal)} onClose={() => setResultModal(null)}>
        {resultModal && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div style={{ position: 'relative', width: 76, height: 100, flex: 'none', borderRadius: 8, background: '#fff', boxShadow: '0 0 0 1px var(--line), var(--shadow)' }}>
                {resultModal.doc.thumb && (
                  <img src={resultModal.doc.thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top', display: 'block', borderRadius: 8 }} />
                )}
                <div style={{ position: 'absolute', right: -10, bottom: -10, width: 34, height: 34, borderRadius: '50%', background: 'var(--ok)', color: '#fff', display: 'grid', placeItems: 'center', border: '3px solid var(--bg)', animation: 'smPop .5s .15s both' }}>
                  <span className="ms" style={{ fontSize: 20 }}>check</span>
                </div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28, lineHeight: 1.05 }}>PDF listo</div>
                <div style={{ fontSize: 14.5, fontWeight: 550, marginTop: 6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{resultModal.doc.name}</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink3)', marginTop: 2 }}>
                  {fmtSize(resultModal.bytes.byteLength)} · {resultModal.doc.pages} pág.{resultModal.doc.protected ? ' · Protegido' : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleShareBytes(resultModal.bytes, resultModal.doc.name, 'native')}
              className="tap-cta"
              style={{ height: 56, borderRadius: 17, border: 0, background: 'var(--ink)', color: 'var(--bg)', cursor: 'pointer', fontSize: 16, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            >
              <span className="ms" style={{ fontSize: 21 }}>ios_share</span>Compartir
            </button>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {(
                [
                  { how: 'wa', icon: 'chat', label: 'WhatsApp', color: 'oklch(0.6 0.15 150)' },
                  { how: 'mail', icon: 'mail', label: 'Email', color: 'var(--ac)' },
                  { how: 'dl', icon: 'download', label: 'Descargar', color: undefined },
                ] as const
              ).map((x) => (
                <button
                  key={x.how}
                  type="button"
                  onClick={() => void handleShareBytes(resultModal.bytes, resultModal.doc.name, x.how)}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '14px 6px', borderRadius: 16, border: 0, background: 'var(--sf)', cursor: 'pointer', fontSize: 12.5, fontWeight: 550 }}
                >
                  <span className="ms" style={{ fontSize: 24, color: x.color }}>{x.icon}</span>
                  {x.label}
                </button>
              ))}
            </div>
            {resultModal.canSign && (
              <button
                type="button"
                onClick={() => {
                  const r = resultModal;
                  setResultModal(null);
                  setEditorSession({ bytes: r.bytes, name: r.doc.name, origin: 'scan' });
                }}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: 16, border: '1px solid var(--line2)', background: 'transparent', cursor: 'pointer', fontSize: 15, fontWeight: 550 }}
              >
                <span className="ms" style={{ fontSize: 20 }}>signature</span>Firmar este documento
              </button>
            )}
            <button
              type="button"
              onClick={() => { setResultModal(null); setTab('docs'); }}
              style={{ height: 44, border: 0, background: 'none', cursor: 'pointer', fontSize: 14, color: 'var(--ink2)' }}
            >
              Ver en Documentos
            </button>
          </>
        )}
      </BottomSheet>

      {/* Sheet: Document Detail (with Favorite & Folder picker) */}
      <DocDetailSheet
        doc={activeDoc}
        allFolders={collectFolders(docs)}
        busy={activeDocBusy}
        onClose={() => setActiveDoc(null)}
        onOpenEditor={() => {
          if (!activeDoc || !activeDocBytesRef.current) return;
          const bytes = activeDocBytesRef.current;
          const d = activeDoc;
          setActiveDoc(null);
          setEditorSession({ bytes, name: d.name, origin: d.kind === 'signed' ? 'imported' : d.kind });
        }}
        onShare={(how) => {
          if (activeDoc && activeDocBytesRef.current) {
            void handleShareBytes(activeDocBytesRef.current, activeDoc.name, how);
          }
        }}
        onRename={async (newName) => {
          if (!activeDoc) return;
          const updated = await syncEngine.updateDocument({ ...activeDoc, name: newName });
          setActiveDoc(updated);
          await reloadLocal(account.id);
          showToast('Nombre actualizado');
        }}
        onToggleFavorite={async () => {
          if (!activeDoc) return;
          const updated = await syncEngine.updateDocument({ ...activeDoc, favorite: !activeDoc.favorite });
          setActiveDoc(updated);
          await reloadLocal(account.id);
        }}
        onSetFolder={async (folder) => {
          if (!activeDoc) return;
          const updated = await syncEngine.updateDocument({ ...activeDoc, folder });
          setActiveDoc(updated);
          await reloadLocal(account.id);
          showToast(folder ? `Carpeta: ${folder}` : 'Carpeta quitada');
        }}
        onDelete={async () => {
          if (!activeDoc) return;
          await syncEngine.removeDocument(activeDoc);
          await reloadLocal(account.id);
          showToast('Documento eliminado');
        }}
      />

      {/* Sheet: New Signature / Stamp */}
      <NewSigSheet
        open={newSigState.open}
        initialMode={newSigState.mode}
        settings={settings}
        onClose={() => setNewSigState((s) => ({ ...s, open: false, onCreated: undefined }))}
        onSave={handleSaveSig}
        onToast={showToast}
      />

      {/* Sheet: iOS Safari PWA Install Guide */}
      <BottomSheet open={iosInstallOpen} onClose={() => setIosInstallOpen(false)}>
        <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>Instalar Scanholu</div>
        <div style={{ fontSize: 14, color: 'var(--ink2)', lineHeight: 1.5 }}>
          Añade Scanholu a tu pantalla de inicio en iPhone para usarla a pantalla completa y sin conexión:
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 16, background: 'var(--sf)', border: '1px solid var(--line)' }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--acSoft)', color: 'var(--ac)', display: 'grid', placeItems: 'center', flex: 'none' }}>
              <span className="ms" style={{ fontSize: 20 }}>ios_share</span>
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.4 }}>
              <strong>1.</strong> Pulsa el botón <strong>Compartir</strong> en la barra inferior de Safari.
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 16, background: 'var(--sf)', border: '1px solid var(--line)' }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--acSoft)', color: 'var(--ac)', display: 'grid', placeItems: 'center', flex: 'none' }}>
              <span className="ms" style={{ fontSize: 20 }}>add_box</span>
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.4 }}>
              <strong>2.</strong> Elige <strong>«Añadir a pantalla de inicio»</strong> y pulsa <strong>Añadir</strong>.
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIosInstallOpen(false)}
          className="tap-cta"
          style={{ height: 52, borderRadius: 16, border: 0, background: 'var(--ink)', color: 'var(--bg)', cursor: 'pointer', fontSize: 15, fontWeight: 600 }}
        >
          Entendido
        </button>
      </BottomSheet>

      {/* Sheet: PIN Setup */}
      <PinSetupSheet
        open={pinSheetOpen}
        onClose={() => setPinSheetOpen(false)}
        onSave={(pinHash, pinSalt) => {
          patchSettings({ pinHash, pinSalt });
          showToast('PIN activado');
        }}
      />

      {/* Sheet: Account */}
      <BottomSheet open={accountSheetOpen} onClose={() => setAccountSheetOpen(false)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'oklch(0.52 0.15 264)', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 20, fontWeight: 600, flex: 'none' }}>
            {getInitials(displayName)}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 600 }}>{displayName}</div>
            <div style={{ fontSize: 13.5, color: 'var(--ink3)', marginTop: 2 }}>@{account.username}</div>
          </div>
        </div>
        <div style={{ fontSize: 13, color: 'var(--ink2)', lineHeight: 1.5, padding: '0 4px' }}>
          {syncEngine.isLocalMode
            ? 'Tus firmas, sellos y documentos se guardan de forma privada en este dispositivo.'
            : 'Conectado a la API de Scanholu. Inicia sesión en otro móvil para ver tus documentos sincronizados.'}
        </div>
        <button
          type="button"
          onClick={() => { setAccountSheetOpen(false); setSignOutSheetOpen(true); }}
          style={{ height: 50, borderRadius: 15, border: '1px solid var(--line2)', background: 'transparent', color: 'var(--bad)', cursor: 'pointer', fontSize: 15, fontWeight: 550, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          <span className="ms" style={{ fontSize: 20 }}>logout</span>Cerrar sesión
        </button>
      </BottomSheet>

      {/* Sheet: Sign out confirm */}
      <BottomSheet open={signOutSheetOpen} onClose={() => setSignOutSheetOpen(false)}>
        <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>¿Cerrar sesión?</div>
        <div style={{ fontSize: 14, color: 'var(--ink2)', lineHeight: 1.5 }}>
          {syncEngine.isLocalMode
            ? 'Tu cuenta local sigue guardada en este dispositivo. Podrás volver a entrar con tu usuario y contraseña.'
            : 'Tus datos sincronizados siguen seguros en el servidor.'}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <button type="button" onClick={() => setSignOutSheetOpen(false)} style={{ height: 52, borderRadius: 16, border: 0, background: 'var(--sf2)', cursor: 'pointer', fontSize: 15, fontWeight: 500 }}>Cancelar</button>
          <button type="button" onClick={() => void handleSignOut()} style={{ height: 52, borderRadius: 16, border: 0, background: 'var(--bad)', color: '#fff', cursor: 'pointer', fontSize: 15, fontWeight: 600 }}>Cerrar sesión</button>
        </div>
      </BottomSheet>

      {/* Sheet: Clear all confirm */}
      <BottomSheet open={clearSheetOpen} onClose={() => setClearSheetOpen(false)}>
        <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>¿Borrar todo?</div>
        <div style={{ fontSize: 14, color: 'var(--ink2)', lineHeight: 1.5 }}>
          Se eliminarán todos tus documentos, firmas y sellos. Esta acción no se puede deshacer.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <button type="button" onClick={() => setClearSheetOpen(false)} style={{ height: 52, borderRadius: 16, border: 0, background: 'var(--sf2)', cursor: 'pointer', fontSize: 15, fontWeight: 500 }}>Cancelar</button>
          <button type="button" onClick={() => void handleClearAll()} style={{ height: 52, borderRadius: 16, border: 0, background: 'var(--bad)', color: '#fff', cursor: 'pointer', fontSize: 15, fontWeight: 600 }}>Borrar todo</button>
        </div>
      </BottomSheet>

      <BusyOverlay label={busy} />
      <Toast toast={toast} onAction={() => { const a = toast?.action; setToast(null); a?.run(); }} />
    </>
  );
}
