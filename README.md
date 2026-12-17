# Getsuga Desk — Dynamic Island de Productividad (`Tauri v2` + `React 18`)

**Getsuga Desk** es una aplicación de escritorio ultraligera inspirada en *Dynamic Island* y en la estética oscura minimalista *Tensa Zangetsu* (*Bleach*). Se ancla en la parte superior central del monitor principal como una píldora sin bordes (*frameless*), transparente y *always-on-top*, centralizando **Time Focus (Modo Bankai)**, **Tareas Diarias con Barra de Reiatsu** y **Recordatorios con Alerta Híbrida**, todo 100% local, offline y con captura instantánea mediante **Command Palette (`Ctrl + Space`)** y dictado por voz.

---

## 1. Arquitectura y Presupuesto de Rendimiento

```mermaid
flowchart LR
    OS["Windows 10/11 / macOS\n(Cursor, Global Shortcut, Tray)"] <-->|"Click-Through Dinámico (~45ms)\nEventos & Notificaciones"| Core["Tauri v2 Core (Rust)\nsrc-tauri/src/lib.rs"]
    Core <-->|"tauriBridge.ts\n(Fallback seguro en navegador)"| App["App.tsx\nTick Maestro 250ms (getState)"]
    App --> Store["Zustand v5 Persist\nuseGetsugaStore.ts"]
    App --> Island["DynamicIsland UI\n(Framer Motion GPU + WCAG AA)"]
    App --> Cmd["CommandPalette + Alertas\nNLP Español + VoiceProvider"]
    Cmd --> Audio["Web Audio API Procedural\nsrc/utils/audio.ts (0 MP3)"]
```

### Decisiones Técnicas Clave
- **Ventana Nativa y *Click-Through* Estricto (`src-tauri`):** Lienzo transparente `460×560px` (`decorations: false`, `alwaysOnTop: true`, `skipTaskbar: true`). Un hilo ligero en Rust consulta la posición física/lógica del cursor cada `~45ms` frente al `IslandBounds` reportado por `ResizeObserver` en React: fuera de la píldora activa aplica `set_ignore_cursor_events(true)` para **jamás bloquear pestañas del navegador ni menús superiores del SO**.
- **Cero Re-renders en Ticks del Temporizador:** El reloj calcula deltas exactos con `Date.now()` (`endTimeMs - now`), inmune a suspensión del equipo o *throttling* de WebView2. `App.tsx` ejecuta `useGetsugaStore.getState().syncTick(Date.now())` sin suscribirse al estado completo, mientras `TaskItem` y `ReminderItem` están aislados con `React.memo` y selectores atómicos.
- **Animaciones Exclusivas en GPU (`60fps`) y Accesibilidad:** Transiciones mediante `transform`, `opacity` y `clip-path` (spring `stiffness: 420, damping: 32`), efecto **Corte Getsuga (`280ms`)** al completar misiones, contraste **WCAG AA** estricto (`#F8FAFC` y `#94A3B8` sobre `#09090B` al `88%`), `tabular-nums` en todas las cifras dinámicas, áreas clicables mínimas de `32×32px` y soporte completo para `prefers-reduced-motion`.
- **Audio Sintético Procedural (`0 KB` de assets):** Síntesis en memoria con Web Audio API (`playSlash`, `playBankaiStart`, `playBankaiComplete`, `playReminderAlert`, `playClick`) sin archivos externos ni latencia de disco.
- **Voz Desacoplada (`VoiceProvider`):** Implementa `WebSpeechProvider` (`es-ES`) en v1 con degradación elegante a teclado si el entorno restringe el micrófono, dejando listo el punto de extensión `registerCustomVoiceProvider` para conectar `WhisperLocalProvider` en v2.

### Estructura del Proyecto
```text
troko/
├── index.html                        # Lienzo raíz transparente
├── package.json                      # Scripts y dependencias (React 18, Zustand 5, Tauri 2)
├── spec.md                           # Especificación técnica y de producto aprobada
├── src/
│   ├── main.tsx                      # Punto de entrada React
│   ├── App.tsx                       # Orquestador de tick 250ms, alertas híbridas y atajos
│   ├── types/getsuga.ts              # Contratos TypeScript estrictos
│   ├── store/useGetsugaStore.ts      # Estado local persistente, rollover diario y rachas
│   ├── styles/globals.css            # Tokens visuales Ichigo Getsuga y utilidades GPU
│   ├── components/
│   │   ├── island/                   # DynamicIsland, Header, ReiatsuBar, Focus/Tasks/Reminders
│   │   └── command/                  # CommandPalette (NLP + Voz) y ReminderAlertBanner
│   └── utils/
│       ├── parser.ts                 # Parser NLP determinista offline en español
│       ├── audio.ts                  # Sintetizador Web Audio API procedural
│       ├── voice.ts                  # Contrato VoiceProvider + WebSpeechProvider (es-ES)
│       ├── shortcuts.ts              # Captura y validación interactiva de atajos globales
│       ├── exportData.ts             # Exportación/Importación JSON y resumen Markdown
│       └── tauriBridge.ts            # Puente seguro Tauri v2 <-> Frontend
└── src-tauri/                        # Core Rust (ventana, click-through, tray, shortcuts)
```

---

## 2. Requisitos Previos

### Windows 10 / 11 (Plataforma Principal)
1. **Node.js** `>= 20.x` y `npm` `>= 10.x`.
2. **Rust Toolchain (`rustup`)** con el target MSVC estable (`stable-x86_64-pc-windows-msvc`).
   ```powershell
   winget install Rustlang.Rustup
   ```
3. **Microsoft Visual Studio C++ Build Tools** (carga de trabajo *"Desarrollo para el escritorio con C++"*).
4. **Microsoft Edge WebView2 Runtime** (preinstalado en Windows 11 y Windows 10 actualizado).

### macOS (Compatible)
1. **Node.js** `>= 20.x`.
2. **Xcode Command Line Tools:** `xcode-select --install`.
3. **Rust (`rustup`):** `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`.

---

## 3. Instalación, Desarrollo y Compilación

1. **Instalar dependencias del frontend y CLI de Tauri:**
   ```powershell
   npm install
   ```

2. **Modo Desarrollo Nativo (Ventana transparente *Always-on-Top* + System Tray):**
   ```powershell
   npm run tauri dev
   ```

3. **Modo Previsualización Web (Solo navegador en `http://localhost:1420`):**
   > `tauriBridge.ts` detecta automáticamente cuando se ejecuta fuera de Tauri y convierte las llamadas nativas en *no-op* seguros para desarrollar o inspeccionar la UI en cualquier navegador.
   ```powershell
   npm run dev
   ```

4. **Verificación de Tipos TypeScript (`strict`) y Build Frontend:**
   ```powershell
   npm run typecheck
   npm run build
   ```

5. **Generar Ejecutable / Instalador Nativo de Producción (`.msi` / `.exe` en Windows, `.dmg` / `.app` en macOS):**
   ```powershell
   npm run tauri build
   ```
   Los artefactos compilados se generan en `src-tauri/target/release/bundle/`.

---

## 4. Atajos de Teclado y Gestos de la Isla

Los **2 atajos globales** principales son **100% personalizables en vivo** desde el icono de teclado (**Atajos de Teclado**) en la cabecera expandida, con validación instantánea de conflictos del sistema operativo (*rollback* automático si una combinación ya está ocupada por otra app) y opción **Restaurar por defecto**:

| Atajo / Interacción | Contexto | Acción |
| :--- | :--- | :--- |
| **`Ctrl + Space`** *(personalizable)* | Global (cualquier app) o local | Muestra la ventana (si estaba oculta), abre/cierra la **Command Palette**, expande la isla y enfoca el input inmediatamente. |
| **`Ctrl + Shift + Space`** *(personalizable)* / **Botón Ocultar** | Global (cualquier app) o cabecera expandida | **Oculta o restaura** por completo la burbuja flotante (`0%` interferencia de clics mientras está oculta; las alertas críticas la restauran automáticamente). |
| **Arrastrar burbuja / cabecera** (`>= 4px`) | Píldora colapsada o barra izquierda de cabecera expandida | **Mueve libremente** Getsuga Desk a cualquier punto del escritorio o monitores mediante arrastre nativo del SO. |
| **`Esc`** | Isla expandida / Command Palette | Cierra la Command Palette o desancla (*unpin*) y colapsa suavemente la isla. |
| **`1`** | Isla expandida (fuera de inputs) | Cambia a la pestaña **Enfoque (Modo Bankai)**. |
| **`2`** | Isla expandida (fuera de inputs) | Cambia a la pestaña **Tareas Diarias**. |
| **`3`** | Isla expandida (fuera de inputs) | Cambia a la pestaña **Recordatorios**. |
| **`Enter`** | Command Palette / Formularios | Ejecuta la intención NLP detectada o guarda la tarea/recordatorio actual. |
| **Hover `180ms` / Salida `300ms`** | Píldora colapsada / expandida | **Hover Intent:** evita aperturas accidentales al cruzar el borde superior hacia pestañas del navegador. |
| **Clic interno / Foco en input** | Isla expandida | Activa estado **Fijado (*Pinned*)** hasta pulsar `Esc` o hacer clic fuera de la ventana. |

### Acciones desde la Bandeja del Sistema (*System Tray*)
- **Mostrar / Ocultar Burbuja (`Ctrl+Shift+Space`):** Alterna la visibilidad de la ventana flotante (un clic izquierdo directo en el icono de bandeja también muestra y expande la isla).
- **Expandir Isla:** Abre y fija la isla en pantalla.
- **Command Palette (`Ctrl+Space`):** Invoca el capturador rápido de comandos.
- **Silenciar / Activar Audio:** Alterna el estado global `isMuted` del sintetizador Web Audio API.
- **Restablecer Posición:** Muestra, recalcula y centra la ventana en el borde superior del monitor principal.
- **Salir:** Cierra completamente Getsuga Desk.

---

## 5. Ejemplos de Comandos NLP (Texto y Dictado por Voz)

La **Command Palette (`Ctrl + Space`)** analiza tus instrucciones en español en tiempo real (**100% local, 0 APIs externas**) mostrando una insignia en vivo de la acción que se ejecutará al pulsar `Enter` (también puedes dictarlos pulsando el botón de micrófono `es-ES`):

| Intención Detectada | Ejemplos de Entrada (Texto o Voz) | Resultado en Getsuga Desk |
| :--- | :--- | :--- |
| **Modo Bankai (Focus)** | `Enfoque 45 min`<br>`Bankai 50/10`<br>`Focus 25`<br>`Pomodoro` | Activa el **Modo Bankai** (aura carmesí `#E11D48`), reproduce la resonancia sintética de inicio y colapsa la isla con la cuenta regresiva `MM:SS`. |
| **Recordatorio (Hora Exacta)** | `Recordar entrenar a las 18:00`<br>`Recordarme a las 09:30 llamar al cliente`<br>`15:00 Reunión de arquitectura` | Programa un recordatorio para la hora `HH:mm`. Al llegar el minuto exacto, auto-expande la isla con alerta sonora + notificación nativa del SO y botones **Hecho** / **Posponer 10 min**. |
| **Recordatorio (Relativo)** | `Recordar en 15 min revisar despliegue`<br>`Recordarme en 30 minutos pausar horno` | Calcula automáticamente `hora actual + X min` (`HH:mm`) y agenda el recordatorio. |
| **Tarea Prioridad Alta** | `Tarea urgente revisar facturas`<br>`Urgente: enviar presupuesto Q3`<br>`Importante cerrar PR de pagos`<br>`Actualizar credenciales !alta` | Crea una misión en **Tareas Diarias** en la parte superior con indicador carmesí de prioridad **Alta**. |
| **Tarea Prioridad Normal** | `Tarea documentar endpoints`<br>`Revisar métricas de conversión` | Fallback inteligente: crea una tarea diaria con prioridad **Normal** (indicador azul *Shikai* `#00D2FF`). |

---

## 6. Persistencia Local, Rollover Diario y Portabilidad de Datos

- **Almacenamiento 100% Offline:** Todos los datos se guardan localmente bajo la clave `getsuga-desk-v1`. Ningún dato sale de tu equipo.
- **Rollover Diario y Racha (*Streak*):** Al cambiar de fecha local (`YYYY-MM-DD`), Getsuga Desk archiva automáticamente las tareas completadas del día anterior, conserva tus pendientes activos y suma **`+1` a tu racha diaria** si completaste al menos una tarea o una sesión de enfoque Bankai.
- **Limpieza con Deshacer (`5s`):** El botón *"Limpiar completadas"* despeja tu lista diaria manteniendo un banner de **Deshacer** durante 5 segundos por seguridad.
- **Menú de Portabilidad (Cabecera de la Isla Expandida):**
  - **Copiar Resumen Markdown:** Copia al portapapeles un informe limpio del día con fecha, racha actual, minutos enfocados en Modo Bankai, tareas completadas `[x]` y pendientes `[ ]` listo para pegar en Notion, Obsidian, Slack o GitHub.
  - **Exportar Respaldo JSON:** Descarga una instantánea completa (`getsuga-backup-YYYY-MM-DD.json`) con tareas, recordatorios, estadísticas y preferencias.
  - **Importar Respaldo JSON:** Valida la estructura del archivo y restaura tu estado local de inmediato.
