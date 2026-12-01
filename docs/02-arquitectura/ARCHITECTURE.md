# Arquitectura de Software y Patrones de Diseño — Scanholu

## 1. Principios de ingeniería

Scanholu está diseñada como una **PWA local-first** con backend multiusuario escalable, priorizando cuatro objetivos técnicos:

1. **Fluidez táctil sin bloqueos (60 fps)**: toda la visión artificial del escáner (umbral de Otsu, detección de bordes, homografía y eliminación de sombras) se ejecuta en **Web Workers** mediante `Transferable ArrayBuffers`, manteniendo el hilo principal libre.
2. **Carga inicial ligera (≤ 170 KB gzip)**: el shell principal (React + Zustand + CSS Tokens + IndexedDB) se carga de forma inmediata (~124 KB gzip), mientras los motores pesados (`pdf-lib`, `pdfjs-dist`, `jspdf`, `scanner.worker`) se cargan bajo demanda mediante `import()` dinámico.
3. **Resiliencia 100 % offline + sincronización multiusuario**: toda escritura se persiste primero en `IndexedDB` con cola **Outbox**; cuando la API está disponible, se sincroniza de forma incremental contra **Fastify + Prisma + PostgreSQL** con aislamiento estricto por `ownerId`.
4. **Desacoplamiento por puertos y adaptadores**: lógica pura de dominio testeable en Node sin navegador ni base de datos.

---

## 2. Arquitectura del monorepo (`app/web` + `app/api` + `infra/`)

```mermaid
flowchart TD
  UI["app/web · UI Layer (React + CSS Tokens de DESIGN.md)"] --> Features["Features (pdf-editor, doc-scanner, doc-creator, auth, signatures)"]
  Features --> Ports["Client Ports (IndexedDB, SyncEngine, PdfEngine, ScannerClient)"]
  Ports --> LocalAdapter["IndexedDB + Outbox Queue (Offline 100%)"]
  Ports --> ApiAdapter["HTTP Sync Client (JWT + Refresh Cookie)"]
  Ports --> WorkerAdapter["Web Workers (CV + PDF Lazy)"]
  ApiAdapter --> Nginx["infra · Nginx Unprivileged + Static PWA"]
  Nginx --> Fastify["app/api · Fastify Hexagonal (Domain / Application / Infra)"]
  Fastify --> Prisma["Prisma ORM -> PostgreSQL"]
  Fastify --> BlobStore["Private PDF Storage (per ownerId)"]
```

### Estructura de carpetas

```text
scanholu/
├─ pnpm-workspace.yaml
├─ app/
│  ├─ web/                    # PWA Frontend (Vite + React 19 + TS + FSD + Workbox)
│  │  ├─ public/icons/        # Iconos PWA 192/512 + maskable
│  │  └─ src/
│  │     ├─ app/              # Orquestación, tema, PWA install/update, launchQueue
│  │     ├─ styles/           # tokens.css, reset.css, animations.css (DESIGN.md)
│  │     ├─ entities/         # Modelos y lógica pura (document, signature, template, user)
│  │     ├─ features/         # auth, home, docs, signature-vault, settings, pdf-editor, doc-scanner, doc-creator
│  │     ├─ widgets/          # tabbar, bottom-sheet, toast
│  │     └─ shared/           # lib/ (history, crypto, format, canvas) + adapters/ (indexeddb, syncClient, scanner worker, pdf lazy)
│  └─ api/                    # Backend Fastify 5 (Hexagonal) + Prisma 6
│     ├─ prisma/              # schema.prisma
│     └─ src/
│        ├─ config/           # Validación de entorno con Zod
│        ├─ domain/           # Entidades, errores de dominio y puertos (repositorios, storage, crypto)
│        ├─ application/      # Casos de uso (AuthService, SyncService, BlobService)
│        └─ infrastructure/   # Fastify HTTP, JWT (jose), scrypt, Prisma repos, LocalBlobStorage
└─ infra/
   ├─ docker/                 # Dockerfile.web, Dockerfile.api, docker-compose.yml
   └─ nginx/                  # default.conf, security-headers.conf (/healthz, CSP, caché PWA)
```

---

## 3. Patrones de diseño aplicados

| Patrón | Dónde se aplica | Beneficio concreto |
|---|---|---|
| **Hexagonal (Ports & Adapters)** | `app/api` (`UserRepository`, `SyncRepository`, `BlobStoragePort`, `PasswordHasher`, `TokenService`) y `app/web` (`syncClient`, `indexeddb`) | Permite sustituir el almacenamiento de disco por S3/MinIO o testear toda la API en memoria sin levantar PostgreSQL. |
| **Feature-Sliced Design (FSD) ligero** | `app/web/src/{entities,features,widgets,shared}` | Aísla cada funcionalidad (Escáner, Editor PDF, Creador, Bóveda de firmas) para escalar sin acoplamiento. |
| **Command / Memento** | `HistoryStack<T>` en el Editor PDF | Historial **Deshacer / Rehacer** (`Undo / Redo`) con agrupación temporal de arrastres y memoria acotada (60 pasos). |
| **Strategy** | Filtros de escaneo (`enhanced`, `original`, `gray`, `bw`), modos de captura (`doc` vs `id-card` AEPD), métodos de firma y canales de compartición | Permite incorporar nuevos filtros, exportadores o canales sin modificar código existente. |
| **Repository + Outbox (Local-First)** | `indexeddb.ts` + `syncClient.ts` | Escrituras locales instantáneas (`0 ms` percibidos) con sincronización incremental y reintento automático al recuperar conexión. |
| **Worker Proxy** | `ScannerWorkerClient` sobre `scanner.worker.ts` | Oculta `postMessage` y transferibles tras promesas `async/await`, con fallback transparente si `Worker` no está disponible. |
| **Compound Components** | `BottomSheet`, `FloatingTabbar`, `ToggleSwitch`, `Toast` | Garantiza consistencia estricta con `DESIGN.md`, accesibilidad (`Escape`, `role="dialog"`, `:focus-visible`) y `safe-area-inset`. |

---

## 4. Seguridad y aislamiento multiusuario

- **Autenticación**: contraseñas hasheadas con `crypto.scrypt` + comparación en tiempo constante (`timingSafeEqual`); tokens de acceso JWT (`HS256`, 15 min) + refresh tokens rotados en cookie `HttpOnly`, `SameSite=Lax`, invalidando tokens reutilizados o cerrados.
- **Protección contra fuerza bruta**: rate limiting estricto (`15 req/min`) en `/api/v1/auth/login` y `/api/v1/auth/register`, y cooldown local de `30 s` tras 5 fallos consecutivos de PIN (`PBKDF2-SHA256` con salt aleatorio).
- **Aislamiento por propietario (`ownerId`)**: cada operación de `sync/push`, `sync/pull` y `blobs/:docId` exige pertenencia estricta al usuario autenticado (`403` ante intento de sobrescritura cruzada, `404` en acceso a blobs ajenos).
- **Validación de binarios y rutas**: comprobación de magic bytes `%PDF-` en subidas, validación estricta de identificadores contra *path traversal*, límite de tamaño en metadatos JSON (`1,5 MB`) y rechazo de arranque en producción si los secretos JWT no cumplen el mínimo de seguridad.

---

## 5. Despliegue (Docker + Nginx)

- **`infra/docker/Dockerfile.web`**: build multi-stage (`node:22-alpine` → `nginxinc/nginx-unprivileged:1.27-alpine`) en puerto `8080`, con compresión gzip, caché inmutable para `/assets/*`, `no-cache` para `sw.js` y `manifest.webmanifest`, cabeceras CSP/HSTS/`camera=(self)`, proxy `/api/` hacia Fastify y `/healthz`.
- **`infra/docker/Dockerfile.api`**: ejecuta `prisma migrate deploy` y arranca Fastify como usuario sin privilegios sobre volumen persistente de PDFs.
- **`infra/docker/docker-compose.yml`**: levanta el stack completo (`PostgreSQL 16` + `api` + `web`) listo para VPS/Coolify.
