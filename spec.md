# Especificación Técnica y de Producto — Getsuga Desk (`spec.md`)

> **Estado:** Pendiente de aprobación  
> **Versión:** 1.0.0  
> **Inspiración:** Dynamic Island / Troko-Desk × Ichigo Kurosaki (*Tensa Zangetsu* — Bleach)

---

## 1. Visión General y Objetivos
**Getsuga Desk** es una aplicación de escritorio ultraligera tipo *Dynamic Island* anclada en la parte superior central del monitor principal (*frameless*, transparente y *always-on-top*). Centraliza **Time Focus (Modo Bankai)**, **Tareas Diarias** y **Recordatorios** con captura ultrarrápida mediante **Command Palette (`Ctrl + Space`)** y entrada por voz, manteniendo un consumo mínimo de RAM y CPU y almacenamiento 100% local/offline.

---

## 2. Decisiones de Diseño Acordadas (`/interview`)
1. **Sistema Operativo Objetivo:** **Windows 10/11 como prioridad principal** (optimizado para WebView2, barra superior libre, *click-through* nativo y *System Tray*), manteniendo arquitectura y atajos compatibles con macOS (`CmdOrControl+Space`).
2. **Posicionamiento, Expansión y Multimonitor:** Anclada fija en el centro superior del **monitor principal**. Se expande por **Hover Intent** (`180ms` entrada / `300ms` salida) y pasa a estado **fijado temporal (*pinned*)** al hacer clic dentro o enfocar un input, cerrándose únicamente al pulsar `Esc` o hacer clic fuera de la isla.
3. **Intensidad Visual ("Tensa Zangetsu" Equilibrado):** Estética oscura minimalista de alto contraste con iconografía SVG sutil (emblema Shinigami / máscara Hollow estilizada), auras limpias *Shikai* (azul) y *Bankai* (carmesí), y animación de **Corte Getsuga** rápida (`280ms`) sin saturar con partículas pesadas.
4. **Reconocimiento de Voz:** Arquitectura desacoplada mediante interfaz `VoiceProvider`. En **v1** implementa `WebSpeechProvider` (Web Speech API en `es-ES`) con degradación elegante automática a entrada de texto si WebView2 o permisos del SO restringen el micrófono, dejando el contrato listo para conectar `WhisperLocalProvider` en v2.
5. **Persistencia, Cierre Diario y Portabilidad:** Estado 100% local con Zustand `persist`. Incluye **rollover diario automático** al cambiar de fecha (`YYYY-MM-DD`) que archiva/limpia completadas previas y actualiza la **racha diaria (*streak*)**, además de utilidades discretas para **Exportar/Importar respaldo JSON** y **Copiar resumen diario en Markdown** al portapapeles.
6. **Sistema de Alertas y Notificaciones (Híbrido):** Al vencer un recordatorio o finalizar un bloque Focus, la isla se **auto-expande** con pulso visual + alerta sonora sintética (Web Audio API) y emite en paralelo una **notificación nativa del SO** como respaldo cuando el usuario está en aplicaciones a pantalla completa.

---

## 3. Stack Tecnológico y Presupuesto de Rendimiento

| Capa | Tecnología | Reglas de Optimización Obligatorias |
| :--- | :--- | :--- |
| **Core Nativo** | Tauri v2 (Rust) | Ventana única sin decoraciones, transparente, `alwaysOnTop`, `skipTaskbar`, *System Tray*, `global-shortcut` y `notification`. |
| **Frontend UI** | React 18 + TypeScript (`strict`) | Componentes desacoplados; `React.memo` obligatorio en ítems de listas (`TaskItem`, `ReminderItem`) para aislar ticks del reloj. |
| **Estado Local** | Zustand (`persist`) | Selectores atómicos estrictos (`useGetsugaStore(s => s.campo)`). Prohibido suscribir contenedores raíz al estado completo. |
| **Estilos y Motion** | Tailwind CSS + Framer Motion | Animaciones exclusivas en GPU (`transform`, `opacity`, `clip-path`). Prohibido animar `width`/`height`/`top`/`left` por layout thrashing sin proyección GPU o usar físicas pesadas en reposo. |
| **Tiempo** | `Date.now()` Timestamps | El temporizador guarda `endTimestamp` / `remainingMs` y calcula deltas reales cada tick (`250ms`–`500ms`), inmune a suspensión del SO o *throttling* de WebView2. |
| **Audio** | Web Audio API pura | Síntesis procedural en memoria (0 archivos `.mp3`/`.wav` externos, 0 latencia de red/disco) con botón global de *Mute*. |

---

## 4. Arquitectura de Ventana y *Click-Through* Estricto (Windows WebView2)
Para garantizar que el lienzo transparente de la ventana (`~460x520px` reservado para sombras, auras y Command Palette) **jamás bloquee pestañas del navegador ni menús superiores del SO**:
- La ventana Tauri se posiciona centrada arriba (`y = 8px` o pegada al borde superior con margen de respiración para el aura) en el monitor principal.
- **Gestión de Hit-Box Dinámico:**
  - Fuera del rectángulo interactivo actual de la isla (colapsada `~220x36px` o expandida `~420xNpx`), la ventana mantiene `set_ignore_cursor_events(true)` a nivel nativo de Windows.
  - Un bucle ligero en Rust (o coordinación de coordenadas del cursor respecto al *bounding box* reportado por el frontend) conmuta `set_ignore_cursor_events(false)` únicamente cuando el puntero entra en la zona activa de la isla o cuando se invoca `Ctrl + Space` / alerta activa.
  - Cuando el usuario hace clic fuera de la isla estando *pinned*, se detecta pérdida de foco (`blur`) o clic externo y la isla regresa suavemente a estado colapsado + *click-through*.
- **System Tray:** Ícono en bandeja del sistema con acciones rápidas: *Mostrar/Expandir Isla*, *Command Palette (`Ctrl+Space`)*, *Silenciar Audio*, *Restablecer Posición* y *Salir*.

---

## 5. Sistema Visual y Estándares UX/UI ("Ichigo Getsuga")

### 5.1 Paleta y Contraste (WCAG AA Estricto)
- **Superficie Base:** `#09090B` al `88%` de opacidad (`rgba(9, 9, 11, 0.88)`) + `backdrop-blur-md` + borde `1px solid rgba(255, 255, 255, 0.08)`.
- **Tipografía:**
  - Texto primario: `#F8FAFC` (contraste > 17:1 sobre superficie).
  - Texto secundario / metadatos: `#94A3B8` (contraste > 7:1 sobre superficie).
  - **Regla estricta:** Prohibido usar rojo neón o cian saturado en textos largos o descripciones de tareas.
  - `font-variant-numeric: tabular-nums` (`tabular-nums`) obligatorio en temporizadores (`24:59`), horas (`15:00`) y contadores (`4/7`).
- **Acentos de Energía (solo bordes, indicadores, barras y auras):**
  - **Modo Shikai (Reposo / Productividad diaria):** `#00D2FF` (Azul espiritual).
  - **Modo Bankai (Focus activo / Prioridad Alta / Alerta crítica):** `#E11D48` y destello `#FF003C` (Carmesí *Getsuga Tenshou*).

### 5.2 Ley de Hick y Dimensiones por Estado
1. **Estado Colapsado (`~220px × 36px`, `border-radius: 9999px`):**
   - Máximo **3 elementos visibles**:
     1. **Ícono SVG de Estado:** Emblema Shinigami en Shikai o máscara/luna carmesí en Bankai.
     2. **Indicador Principal:** Cuenta regresiva activa (`24:12`) en Bankai, o próxima actividad/progreso (`3/5 tareas` o `15:00 Reunión`) en Shikai.
     3. **Barra de Reiatsu (`2px` en borde inferior):** Refleja visualmente el `%` de tareas completadas del día (en Shikai) o el progreso del bloque Focus actual (en Bankai).
2. **Estado Expandido (`~420px` ancho, altura adaptable con tope scrolleable):**
   - **Cabecera Diaria:** Fecha corta, `%` de Reiatsu (progreso diario), contador de **racha (*streak*)** con ícono sutil, toggle de sonido (*Mute*) y menú compacto de datos (Exportar/Importar JSON, Copiar Markdown).
   - **Navegación de 3 Pestañas (`1` Enfoque | `2` Tareas | `3` Recordatorios):** Indicador deslizante en GPU (`layoutId`).
   - **Estados Vacíos Útiles:** Sugerencias accionables de 1 clic (ej. *"Sin tareas hoy — Pulsa Enter o Ctrl+Space para invocar tu primera misión"*).

### 5.3 Ley de Fitts, Teclado y Accesibilidad
- Todo botón interactivo tiene área clicable mínima de **`32×32px`** y atributo `aria-label` descriptivo.
- **Atajos Globales e Internos:**
  - `Ctrl + Space` (Global): Abre/cierra la **Command Palette** enfocando el input de texto inmediatamente.
  - `Esc`: Cierra Command Palette o desancla y colapsa la isla.
  - `1` / `2` / `3` (cuando no se escribe en un input): Cambia entre `Enfoque`, `Tareas` y `Recordatorios`.
  - `Enter`: Confirma acción principal, crea tarea/recordatorio o ejecuta comando NLP.

### 5.4 Física y Animaciones a 60fps
- **Hover Intent:** `180ms` de espera con el cursor dentro antes de expandir; `300ms` de gracia al salir antes de colapsar (si no está *pinned*).
- **Transición de Isla:** Spring interrumpible (`stiffness: 420, damping: 32`).
- **Efecto Corte Getsuga (`280ms`):** Al marcar una tarea como completada, un haz diagonal/horizontal (`transform: scaleX` + `opacity` en GPU) cruza la fila, aplica tachado suave y atenúa la tarea.
- **Modo Bankai sin Distracciones:** Mientras el temporizador Bankai corre, se desactivan animaciones secundarias; únicamente permanece una **respiración de aura carmesí lenta (`4s` loop en `opacity`)**.
- **Accesibilidad Motora:** Respeto total a `prefers-reduced-motion` (sustituye springs/cortes por transiciones instantáneas de opacidad de `120ms`).

---

## 6. Especificación Funcional Detallada

### 6.1 Time Focus (Modo Bankai)
- **Presets rápidos:** `25/5` (Pomodoro clásico), `50/10` (Deep Work) y selector **Personalizado** (`1`–`180` min enfoque / `1`–`60` min descanso).
- **Flujo de Inicio:** Al iniciar sesión de enfoque:
  1. El tema cambia a **Modo Bankai** (borde/aura `#E11D48`).
  2. Se reproduce sonido sintético de activación (*Bankai resonance*).
  3. La isla se **colapsa automáticamente** mostrando el emblema carmesí + cuenta regresiva `MM:SS` (`tabular-nums`) + progreso en la Barra de Reiatsu.
- **Controles:** Pausar/Reanudar, Reiniciar, Saltar fase (Enfoque ↔ Descanso) y Cancelar.
- **Finalización:** Al llegar a `00:00`, auto-expande la isla, dispara alerta híbrida (sonido + pulso + notificación nativa SO), registra los minutos enfocados en las métricas del día y ofrece iniciar descanso o nuevo bloque con 1 clic.

### 6.2 Tareas Diarias y Barra de Reiatsu
- **Creación Rápida:** Input superior siempre accesible en pestaña `Tareas` (`Enter` para añadir). Selector rápido de prioridad:
  - `Alta` → Indicador lateral carmesí (`#E11D48`).
  - `Normal` → Indicador lateral azul Shikai (`#00D2FF`).
- **Ordenamiento:** Tareas pendientes primero (`Alta` sobre `Normal`), completadas debajo.
- **Completado y Limpieza con *Undo*:**
  - Completar dispara el **Corte Getsuga (`280ms`)** y recalcula inmediatamente la **Barra de Reiatsu** (`completadas / total * 100%`).
  - Botón **"Limpiar completadas"** archiva las tareas hechas y muestra un toast discreto interno con botón **"Deshacer" durante `5s`**.
- **Rollover Diario y Racha (*Streak*):**
  - Al detectar cambio de día local (`YYYY-MM-DD`), archiva las tareas completadas del día anterior en el historial ligero, conserva las pendientes no resueltas y suma `+1` a la racha si el día previo tuvo al menos 1 tarea completada o 1 sesión Bankai terminada.

### 6.3 Recordatorios con Alerta Híbrida
- **Creación:** Hora (`HH:mm`) + título descriptivo (ej. `15:00 - Reunión de diseño`).
- **Vencimiento Exacto:** Un verificador basado en `Date.now()` comprueba recordatorios pendientes:
  - Al alcanzar `HH:mm`, marca estado `ringing`, **auto-expande y fija la isla** mostrando tarjeta destacada de alerta en la parte superior, ejecuta sonido sintético Web Audio API y lanza notificación nativa del SO.
  - **Acciones de 1 clic (`>= 32x32px`):** **Hecho** (marca completado con corte suave) y **Posponer 10 min** (recalcula `HH:mm + 10m` y colapsa la alerta).

### 6.4 Command Palette (`Ctrl + Space`), NLP Local y Voz
- **Invocación:** `Ctrl + Space` desde cualquier aplicación expande la isla directamente en modo **Command Palette** con foco inmediato en el campo de comando y previsualización en vivo (*live badge*) de la intención detectada.
- **Parser NLP Determinista Local (Español, 0 APIs externas):**
  1. **Recordatorios:** Patrones como *"Recordar [texto] a las HH:MM"*, *"Recordarme en X min [texto]"*, *"Aviso HH:MM [texto]"* → Crea `Reminder`.
  2. **Modo Bankai / Focus:** Patrones como *"Enfoque 45 min"*, *"Bankai 30"*, *"Focus 50/10"*, *"Pomodoro"* → Inicia `FocusSession` inmediatamente.
  3. **Tareas con Prioridad:** Patrones como *"Tarea urgente [texto]"*, *"Urgente: [texto]"*, *"Importante [texto]"*, o sufijo *"!alta"* → Crea `Task` con prioridad `high`.
  4. **Fallback Inteligente:** Cualquier otro texto libre (ej. *"Tarea revisar PR"* o simplemente *"Revisar facturas"*) → Crea `Task` con prioridad `normal`.
- **Entrada por Voz (`VoiceProvider`):**
  - Botón de micrófono (`>= 32x32px`) y atajo interno para dictado.
  - Implementación v1 `WebSpeechProvider` transcribe en tiempo real al input del Command Palette para confirmar con `Enter` o auto-ejecutar. Si el entorno no soporta `SpeechRecognition` o deniega micrófono, muestra aviso no intrusivo manteniendo el flujo por teclado intacto.
- **Sintetizador Web Audio API (`src/utils/audio.ts`):**
  - Sonidos cortos, limpios y armónicos generados con `OscillatorNode` + `GainNode` + filtros:
    - `playSlash()`: barrido rápido de frecuencia + ruido filtrado (`~140ms`) para Corte Getsuga.
    - `playBankaiStart()`: acorde grave resonante ascendente (`~380ms`).
    - `playAlert()`: doble pulso cristalino tipo campana Shinigami (`~450ms`).
    - `playClick()`: micro-pulso sutil opcional.
  - Respeta estado persistente `muted: boolean`.

### 6.5 Exportación, Importación y Resumen Markdown
- Accesible desde un icono discreto en la cabecera expandida:
  - **Copiar Resumen Markdown:** Copia al portapapeles el reporte del día (`Fecha`, `Racha`, `Minutos Bankai`, `[x] Tareas completadas`, `[ ] Pendientes`).
  - **Exportar JSON:** Descarga/guarda snapshot completo del store (`tasks`, `reminders`, `stats`, `settings`).
  - **Importar JSON:** Valida esquema básico y restaura estado local de forma segura.

---

## 7. Criterios de Aceptación para `/review`
1. `tsc --noEmit` y build de frontend/Tauri sin errores ni tipos `any` injustificados.
2. *Click-through* verificado fuera del *bounding box* de la isla en Windows y *hover intent* exacto (`180ms` / `300ms`) + *pinning* al interactuar.
3. Cero re-renders de listas de tareas/recordatorios durante los ticks del temporizador Bankai.
4. Contraste WCAG AA cumplido (`#F8FAFC` y `#94A3B8` sobre `#09090B` 88%), `tabular-nums` en todas las cifras dinámicas y targets `>= 32x32px` con `aria-label`.
5. Funcionamiento offline 100% verificado para Parser NLP, Audio sintético, persistencia y exportación.
