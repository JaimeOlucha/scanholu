# DESIGN.md — Scanholu

> **Contrato visual y de UX de Scanholu.** Define todos los tokens OKLCH, proporciones, tipografías, animaciones y patrones de interacción para mantener la estética editorial táctil de forma consistente en toda la aplicación.

---

## 1. Identidad estética y principios High-End

Scanholu responde a una dirección de **utilidad editorial táctil** (*Paper & Ink Minimalism*): se siente como una herramienta de papelería contemporánea de alta precisión (al nivel de Things, Craft o Linear en móvil), evitando la estética sobrecargada de los escáneres clásicos llenos de banners, degradados agresivos o menús anidados.

### Por qué se percibe premium (los 6 pilares innegociables)

1. **Superficie de papel cálido, no blanco clínico**: el lienzo base es hueso cálido (`#F5F4F0`) en claro y carbón orgánico (`#0F0F0E`) en oscuro; las tarjetas elevadas usan blanco puro (`#FFFFFF`) sobre el fondo cálido con un micro-borde hairline (`1px solid var(--line)`) y sombra difusa de doble capa.
2. **Contraste editorial de tipografías**: titulares grandes en `Instrument Serif` (peso 400, tracking negativo `-0.02em`, interlineado compacto `1.0–1.05`) emparejados con `Geist` para la interfaz funcional. El resultado aporta carácter artesanal sin sacrificar legibilidad en controles pequeños.
3. **Acento único y disciplinado (Cobalto OKLCH)**: toda la app es monocromática (papel + tinta) salvo un único azul tinta cobalto perceptualmente calibrado (`oklch(0.48 0.17 264)` en claro, `oklch(0.72 0.13 264)` en oscuro) reservado para el estado activo de edición, foco, selección y enlaces de acción.
4. **Inversión de alto contraste en el CTA principal (`--hero`)**: la tarjeta principal de Inicio (*Firmar un PDF*) y los botones de acción primaria invierten el esquema (carbón `#161615` con texto `#F5F4F0` en modo claro; marfil `#F3F2EE` con texto `#0F0F0E` en modo oscuro), anclando la jerarquía visual al instante.
5. **Contextos de trabajo diferenciados**:
   - **App principal (Inicio, Documentos, Firmas, Ajustes)**: columna móvil centrada (`max-width: 520px`) flotando sobre un escritorio neutro (`--desk`), con tabbar flotante translúcida de cristal (`backdrop-filter: blur(18px) saturate(1.6)`).
   - **Editor PDF / Creador A4**: inmersivo a pantalla completa sobre superficie `--desk` para que la hoja blanca (`#FFFFFF`) destaque físicamente como papel real.
   - **Escáner**: siempre en modo oscuro absoluto (`#0B0B0A` con tinta `#F3F2EE`) para maximizar el contraste al encuadrar y recortar hojas blancas.
   - **Lienzo de firma y vista previa de sellos**: siempre sobre tarjeta de papel marfil (`#FBFAF7`) con línea base de firma, incluso en tema oscuro, para reproducir cómo lucirá la tinta real sobre papel.
6. **Ergonomía de pulgar y física táctil**: toda acción secundaria o confirmación se resuelve mediante **Bottom Sheets** (radio superior `28px`, tirador centrado `40×5px`, animación elástica `cubic-bezier(.2,.9,.3,1)`), botones con feedback físico de compresión (`active: scale(...)`) y respeto estricto a `env(safe-area-inset-*)`.

---

## 2. Sistema de Tokens

### 2.1 Color (Tema Claro y Tema Oscuro)

| Token | Tema Claro (`:root`) | Tema Oscuro (`[data-theme="dark"]`) | Uso exacto |
|---|---|---|---|
| `--bg` | `#F5F4F0` | `#0F0F0E` | Fondo principal de la app y hojas inferiores |
| `--sf` | `#FFFFFF` | `#1A1A18` | Tarjetas, grupos de ajustes, inputs, teclas PIN |
| `--sf2` | `#ECEBE6` | `#121211` | Control segmentado (track), estados vacíos, botones secundarios |
| `--sf3` | `#DEDDD7` | `#33332F` | Switch inactivo, estado `:active` de teclas numéricas |
| `--desk` | `#E4E3DD` | `#070707` | Fondo exterior en escritorio y mesa de trabajo del Editor/Creador |
| `--ink` | `#161615` | `#F3F2EE` | Texto primario, botones primarios sólidos, iconos activos |
| `--ink2` | `#5C5B56` | `#ABAAA4` | Subtítulos, descripciones, labels de formularios |
| `--ink3` | `#8E8D87` | `#75746F` | Metadatos, secciones uppercase, placeholders, iconos pasivos |
| `--line` | `rgba(22,22,21,.08)` | `rgba(255,255,255,.08)` | Bordes hairline de tarjetas y divisores internos |
| `--line2` | `rgba(22,22,21,.16)` | `rgba(255,255,255,.18)` | Bordes punteados (dropzone/borrador), inputs destacados, tirador |
| `--ac` | `oklch(0.48 0.17 264)` | `oklch(0.72 0.13 264)` | Acento cobalto: enlaces, CTA «Terminar/Crear PDF», selección activa, switches ON |
| `--acInk` | `#FFFFFF` | `#0F0F0E` | Texto/icono sobre `--ac` |
| `--acSoft` | `oklch(0.94 0.035 264)` | `oklch(0.30 0.07 264)` | Fondo suave para iconos clave, badges «Predeterminada» y selección |
| `--hero` | `#161615` | `#F3F2EE` | Fondo de la tarjeta Hero y monograma «S» |
| `--heroInk` | `#F5F4F0` | `#0F0F0E` | Tinta sobre `--hero` |
| `--heroMute` | `rgba(245,244,240,.62)` | `rgba(15,15,14,.60)` | Subtítulo dentro de la tarjeta Hero |
| `--ok` | `oklch(0.58 0.13 155)` | `oklch(0.58 0.13 155)` | Estado sincronizado, PDF listo, «Todo completo» |
| `--bad` | `oklch(0.56 0.19 27)` | `oklch(0.56 0.19 27)` | Acciones destructivas (cerrar sesión, eliminar, errores) |
| `--shadow` | `0 1px 2px rgba(22,22,21,.05), 0 8px 24px rgba(22,22,21,.06)` | `0 1px 2px rgba(0,0,0,.4), 0 8px 24px rgba(0,0,0,.3)` | Elevación estándar de tarjetas |

### 2.2 Colores fijos de dominio (invariantes al tema)

| Uso | Valores |
|---|---|
| Papel de firma / sello | `#FBFAF7` (siempre claro) |
| Fondo de visor de escáner | `#0B0B0A` con texto `#F3F2EE` y acento de recorte `#8EA6FF` |
| Tinta de firma manuscrita (`SIGC`) | `#151515` (Negro), `#1D3A8F` (Azul bolígrafo), `#2446C7` (Azul cobalto) |
| Tinta de sello (`STC`) | `#2A44B5` (Azul sello), `#B3261E` (Rojo oficial), `#151515` (Negro) |
| Color de texto en PDF (`TXC`) | `#111111`, `#1D3A8F`, `#B3261E` |
| Badge pendiente en Creador | Fondo `oklch(0.93 0.06 85)`, texto `oklch(0.38 0.08 70)` |
| Backdrop modal | `rgba(10,10,9,.45)` (Busy overlay: `rgba(10,10,9,.35)`) |
| Toast flotante | Fondo `#161615`, texto `#F5F4F0` (alto contraste fijo) |
| `<meta name="theme-color">` | `#F5F4F0` (claro) / `#0F0F0E` (oscuro), actualizado dinámicamente |

---

## 3. Tipografía e iconografía

### 3.1 Familias tipográficas

| Rol | Familia | Pesos / Estilo | Notas de producción |
|---|---|---|---|
| Display / Editorial | `Instrument Serif` | `400` regular y `400 italic` (monograma `S` y placeholder del pad) | Autoalojar en WOFF2 en producción para funcionamiento 100 % offline |
| UI / Cuerpo | `Geist`, `system-ui`, `-apple-system`, `sans-serif` | `300..700` (usados: `400`, `500`, `550`, `600`) | Autoalojar en WOFF2 variable |
| Iconos | `Material Symbols Rounded` | `opsz 20..48`, `wght 300..500`, `FILL 0..1` | En producción: autoalojar subset o migrar iconos críticos a SVG inline/sprite para 0 dependencia de red offline |
| Firmas tipográficas | `Caveat`, `Homemade Apple`, `Allura`, `Mrs Saint Delafield`, `La Belle Aurore` | Regular / 500-600 | Cargar bajo demanda al abrir la hoja de nueva firma y cachear vía Service Worker |
| Texto incrustado en PDF | `Helvetica` / `HelveticaBold` (`StandardFonts`) | — | Refleja exactamente la tipografía nativa exportada por `pdf-lib` |

### 3.2 Escala tipográfica

| Nivel | Familia | Tamaño | Peso | Line-height / Tracking | Uso |
|---|---|---|---|---|---|
| Hero H1 / Auth H1 | `Instrument Serif` | `44px` | `400` | `1.0–1.02` · `-0.02em` · `text-wrap: balance` | Titular de Inicio y Login |
| Page H1 | `Instrument Serif` | `40px` | `400` | `1.0–1.02` · `-0.02em` | Documentos, Firmas y sellos, Ajustes, Crear documento |
| Sheet Title | `Instrument Serif` | `28px` | `400` | `1.05` | Títulos de todos los Bottom Sheets |
| Brand Wordmark | `Instrument Serif` | `25px` | `400` | `-0.01em` | Cabecera superior «Scanholu» |
| Hero Card Title | `Geist` | `22px` | `600` | `-0.015em` | «Firmar un PDF» |
| Card / Action Title | `Geist` | `15.5–16px` | `600` | `1.25` | Tarjetas secundarias, botones principales |
| Body / Input | `Geist` | `14–15px` | `400–550` | `1.45–1.5` | Inputs (en móvil `≥ 16px` en formularios clave para evitar zoom automático en iOS Safari) |
| Meta / Caption | `Geist` | `12–13px` | `400–500` | `1.35–1.45` | Fechas, tamaños, contador de páginas (`tabular-nums`) |
| Section Eyebrow | `Geist` | `13px` (11px en toolbar) | `600` | `uppercase` · `letter-spacing: .06em` · `--ink3` | «TU FIRMA», «RECIENTES», «USUARIO», «SEGURIDAD» |
| Tabbar / Toolbar Label | `Geist` | `10.5px` | `550` | `nowrap` | Etiquetas de navegación inferior y barra del editor |

---

## 4. Geometría, Espaciado y Elevación

| Elemento | Radio (`border-radius`) | Altura / Dimensión | Notas |
|---|---|---|---|
| Bottom Sheet | `28px 28px 0 0` | `max-height: 88–94dvh` | Tirador `40×5px` (`--line2`) arriba centrado |
| Hero Card | `26px` | `padding: 22px`, `gap: 28px` | — |
| Floating Glass Tabbar | `24px` | `height: 68px`, `grid 5 cols` | `color-mix(in oklch, var(--sf) 88%, transparent)` + `blur(18px) saturate(1.6)` |
| Tarjetas secundarias / Toolbars | `22px` | `padding: 18px` | Toolbar editor: `max-width: 560px`, `grid 6 cols`, `blur(18px)` |
| Tarjetas de lista / firma / estado vacío | `20px` | — | Contenedor vertical con divisores `1px solid var(--line)` |
| Botón central `+` en Tabbar | `18px` | `52×52px` | Sólido `--ink` / `--bg`, sombra `0 6px 16px rgba(0,0,0,.2)` |
| Grupos de Ajustes / Auth | `18px` | Filas `54–56px` | Estilo lista agrupada iOS |
| CTAs grandes en Sheets | `16–17px` | `52–56px` | Tacto cómodo y seguro |
| Inputs / Chips / Sub-botones | `14–15px` | `48–52px` (inputs) | — |
| Control segmentado | `12–14px` (track) / `9–11px` (activo) | `padding: 3px`, `gap: 2px` | Activo: `--sf` + sombra `0 1px 3px rgba(0,0,0,.12)` |
| Pills / Filtros / Switches | `99px` | Filtros `36px`, Switches `50×30px` (knob `24px`) | — |
| Monograma de marca `S` | `10px` (header `34px`) / `17–18px` (auth/lock `56–60px`) | — | `Instrument Serif` italic en `--hero` / `--heroInk` |

---

## 5. Sistema de Motion y Micro-interacciones

| Keyframe / Transición | Definición | Uso |
|---|---|---|
| `smUp` | `translateY(100%) → 0` (`0.32s cubic-bezier(.2,.9,.3,1)`) | Apertura de todos los Bottom Sheets |
| `smRise` | `translateY(10px) + opacity 0 → 0 + 1` (`0.35–0.4s ease`, `0.25s` en hints/toast) | Entrada de vistas de pestañas, pistas y toasts |
| `smFade` | `opacity 0 → 1` (`0.15–0.25s`) | Backdrops, barra contextual flotante, imágenes escaneadas |
| `smPop` | `scale(.6) → 1.08 (60%) → 1` (`0.5s .15s both`) | Check verde de éxito al terminar un PDF |
| `smSpin` | `rotate(0 → 360deg)` (`0.8–1s linear infinite`) | Spinner de carga y estado de sincronización |
| `smShake0 / 1` | `translateX(±10px)` (`0.4s`) | Error al introducir PIN incorrecto |
| Respuesta táctil (`:active`) | `transform: scale(.985)` (Hero), `scale(.98)` (CTAs), `scale(.97)` (cards), `scale(.94)` (avatar), `scale(.92)` (`+` y obturador) | Feedback inmediato en `0.15s` |

> **Regla obligatoria de accesibilidad en producción**: envolver desplazamientos y escalados en `@media (prefers-reduced-motion: reduce)` degradando a fundidos de opacidad suaves (`≤ 150ms`) o sin animación, manteniendo únicamente el spinner funcional.

---

## 6. Patrones de UX High-End (obligatorios)

1. **Un solo patrón de modales (Bottom Sheets)**: toda selección (acción rápida, elegir firma, crear firma, editar texto, gestionar páginas, exportar/cifrar, resultado/compartir, pedir firma, detalle de documento, PIN, confirmaciones) abre desde abajo con backdrop click-to-close y botón Escape en escritorio.
2. **Confirmación en dos toques para borrados en contexto**: en la ficha de documento, «Eliminar» cambia a estado sólido `--bad` con texto *«Toca otra vez para eliminar»* antes de borrar, evitando diálogos modales encadenados innecesarios.
3. **Interacción directa en el Editor PDF**:
   - Modo «herramienta armada» con píldora flotante cobalto (*«Toca la página para colocar…»* + *Cancelar*).
   - Ítem seleccionado con contorno `2px solid var(--ac)`, manejador de redimensión circular en la esquina inferior derecha (`32×32px` hit area, `16px` visual) y **barra contextual flotante oscura** (`#161615`) centrada encima del elemento (editar, tamaño, color, duplicar, copiar en todas las páginas, eliminar).
   - Atajos de teclado completos en escritorio: `Ctrl/Cmd+Z` (deshacer), `C/X/V/D`, `Delete/Backspace`, `Enter`, `Escape`, flechas de precisión (`Shift` para paso ×5).
4. **Escáner con lupa de precisión (×2.5)**: al arrastrar cualquiera de las 4 esquinas del polígono de recorte, aparece una lupa circular flotante (`96×96px`, desplazada `-140px` en Y para quedar por encima del dedo) con retícula central.
5. **Creador inteligente por bloques**:
   - Rellena `{nombre}`, `{dni}`, `{ciudad}`, `{empresa}` y `{fecha}` desde Ajustes.
   - Detecta automáticamente placeholders `[entre corchetes]` y ofrece una píldora en la barra superior (*«N campos por completar»*) que salta y selecciona el siguiente campo automáticamente.
   - Guarda borrador automáticamente con debounce de `500ms` y ofrece tarjeta de «Continuar borrador» en Inicio.
6. **Toast superior con acción reversible**: los toasts aparecen arriba (respetando `safe-area-inset-top`) y admiten botón contextual *«Deshacer»* (5 s de duración frente a 2.6 s informativos).

---

## 7. Responsive y Adaptación Escritorio

| Rango | Comportamiento actual / objetivo |
|---|---|
| **≤ 520 px (Móvil — ref. 390 px)** | La columna principal ocupa el `100%` del viewport; padding horizontal `20px`; `safe-area-inset-top/bottom`; tabbar flotante a `14px` de los bordes. |
| **521 – 1024 px (Tablet)** | La app principal mantiene la columna centrada de `520px` sobre fondo `--desk` con sombra hairline; el Editor PDF se expande hasta `860px` y el Creador hasta `720px`. |
| **≥ 1025 px (Escritorio — ref. 1440 px)** | Mantiene la claridad enfocada del shell móvil centrado (`520px`) para Inicio/Docs/Firmas/Ajustes (o futura expansión controlada de rejilla en Documentos previa aprobación), mientras el Editor PDF aprovecha hasta `860px` con Drag & Drop global a pantalla completa y atajos de teclado. |

---

## 8. Reglas para añadir nuevas funcionalidades SIN romper la UI

Cuando se diseñe cualquier nueva característica en Scanholu:

1. **Nunca añadir un 6.º elemento a la Tabbar inferior**: la barra inferior mantiene siempre exactamente 5 slots (`Inicio`, `Documentos`, `+`, `Firmas`, `Ajustes`). Las nuevas funciones entran como chips/secciones dentro de sus pestañas, en el menú `+`, en la toolbar contextual o en Bottom Sheets.
2. **Prohibido introducir nuevos colores de marca o gradientes decorativos**: usar exclusivamente los tokens de §2. Cualquier nuevo badge o estado semántico debe derivar de `--sf2`, `--acSoft/--ac`, `--ok` o `--bad`.
3. **Máximo 1 CTA dominante por pantalla/hoja**: jerarquía estricta (1 acción primaria en `--hero` o `--ac`, secundarias en `--sf` o `--sf2`, destructivas en `--bad`).
4. **Foco visible y WCAG 2.2 AA**: todos los controles interactivos mantienen anillos `:focus-visible { outline: 2px solid var(--ac); outline-offset: 2px; }` y contraste AA en tema claro y oscuro.
5. **Objetivos táctiles ≥ 44×44 px**: respetar áreas táctiles generosas en móvil aunque el icono visual mida `20–24px`.
6. **Firma de autoría en la app**: el pie discreto de *Ajustes* (`12px`, `var(--ink3)`, centrado) firma el producto como: `Scanholu 1.0 · Hecha por holu con ♥ en Castellón` (con enlace externo `https://holu.es`, `rel="noopener noreferrer"`), manteniendo el estilo de `holu.es` y `mekavolt.com`.
