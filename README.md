# Scanholu

**Firma sin imprimir. Escanea sin escáner.**

Scanholu es una aplicación web progresiva (PWA) **local-first** con backend multiusuario opcional en **Fastify + Prisma + PostgreSQL** para firmar PDFs, escanear documentos y carnés (con protección modo AEPD) y redactar documentos formales desde móvil y escritorio.

---

## Características principales

- **Editor y firma de PDFs**: firmas manuscritas (trazo con grosor dinámico por velocidad), tipográficas (5 fuentes caligráficas), extraídas de foto (limpieza automática de fondo) y sellos rectangulares/circulares con textura de tinta; texto rápido con datos de perfil, fecha, casillas `✓ / ✗`, replicado en todas las páginas, **Deshacer / Rehacer táctil**, fusión y reordenación de páginas, exportación protegida con contraseña y detección/rellenado de **formularios PDF interactivos (`AcroForm`)**.
- **Escáner en cliente (Web Worker)**: detección automática de bordes (Otsu + componentes conexas), recorte con lupa `×2.5`, corrección de perspectiva por homografía, 4 filtros de limpieza de sombras (`Mejorado`, `Color`, `Gris`, `B/N`) y modo **Carné / DNI** (anverso y reverso en hoja A4) con **Protección AEPD** (conversión a blanco y negro + marca de agua diagonal con motivo y fecha).
- **Creador de documentos A4**: 7 plantillas listas (Justificante, Autorización, Recibo, Carta formal, Declaración responsable, Contrato simple y En blanco) con autorrelleno de perfil, navegación por `[campos]` pendientes y autoguardado de borrador.
- **Organización y privacidad**: **Favoritos** y **carpetas/etiquetas ligeras** en Documentos, bloqueo con PIN (`PBKDF2-SHA256` + cooldown anti-fuerza bruta), desbloqueo biométrico (**WebAuthn** Face ID / huella) y temas Claro / Oscuro / Automático.
- **PWA instalable y offline-first**: funciona al 100 % sin conexión (`IndexedDB` + Workbox), soporta accesos directos (`shortcuts`), apertura directa de PDFs (`file_handlers`), `share_target` y aviso controlado de actualización.
- **Multiusuario escalable**: backend propio en **Fastify (arquitectura hexagonal) + Prisma + PostgreSQL** con aislamiento estricto por `ownerId`, rotación de refresh tokens en cookies `HttpOnly` y validación de archivos `%PDF-`.

---

## Estructura del repositorio

```text
scanholu/
├─ pnpm-workspace.yaml
├─ package.json
├─ .env.example
├─ LICENSE
├─ app/
│  ├─ web/                    # PWA Vite + React 19 + TypeScript (FSD + Workers + Workbox)
│  └─ api/                    # Backend Fastify 5 (hexagonal) + Prisma 6 + PostgreSQL
├─ infra/
│  ├─ docker/                 # Dockerfile.web, Dockerfile.api y docker-compose.yml
│  └─ nginx/                  # Nginx sin privilegios, cabeceras de seguridad y caché PWA
└─ docs/
   ├─ 01-direccion/DESIGN.md          # Sistema de diseño High-End (tokens OKLCH, tipografía, motion)
   └─ 02-arquitectura/ARCHITECTURE.md # Arquitectura de software y patrones de diseño
```

---

## Puesta en marcha rápida

### 1. Desarrollo local (modo local-first offline, sin base de datos)

Requiere Node.js 22+ y `pnpm`:

```bash
pnpm install
pnpm dev:web
```

La app arrancará en `http://localhost:5173` funcionando al 100 % en local con `IndexedDB`.

### 2. Stack completo con Docker (PostgreSQL + Fastify API + Nginx PWA)

```bash
cp .env.example .env
# Edita .env con contraseñas y secretos JWT seguros (>= 32 caracteres)
docker compose -f infra/docker/docker-compose.yml up --build
```

La aplicación completa quedará disponible en `http://localhost:8080` (lista para desplegar detrás de HTTPS en Coolify o cualquier proxy inverso).

### 3. Tests y verificación

```bash
pnpm prisma:generate
pnpm typecheck
pnpm test
pnpm build
```

---

## Documentación técnica

- [Sistema de diseño (`DESIGN.md`)](docs/01-direccion/DESIGN.md) — paleta OKLCH claro/oscuro, tipografía editorial (`Instrument Serif` + `Geist`), geometría, micro-interacciones y reglas de accesibilidad.
- [Arquitectura y patrones (`ARCHITECTURE.md`)](docs/02-arquitectura/ARCHITECTURE.md) — monorepo hexagonal + FSD, Web Workers, carga diferida de motores PDF, sincronización Outbox y estrategia de despliegue.

---

## Licencia

Distribuido bajo licencia [MIT](LICENSE) — © 2026 Jaime Olucha.  
Hecha por [holu](https://holu.es) con ♥ en Castellón.
