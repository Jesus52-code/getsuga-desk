import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  ChevronUp,
  ClipboardCopy,
  Database,
  Download,
  EyeOff,
  GripVertical,
  Keyboard,
  RotateCcw,
  Terminal,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ShortcutSettings } from '../../types/getsuga';
import {
  computeReiatsuPercent,
  DEFAULT_SHORTCUTS,
  useGetsugaStore,
} from '../../store/useGetsugaStore';
import {
  copyDailyMarkdownToClipboard,
  downloadBackupJson,
  parseBackupJson,
} from '../../utils/exportData';
import { captureShortcutFromEvent } from '../../utils/shortcuts';
import {
  hideIslandWindow,
  setShortcutsSuspended,
  startWindowDrag,
  updateGlobalShortcuts,
} from '../../utils/tauriBridge';
import { HollowBankaiEmblem, ReiatsuStreakIcon, ShinigamiEmblem } from './GetsugaIcons';

const HEADER_DRAG_THRESHOLD_PX = 4;

type RecordingTarget = 'commandPalette' | 'toggleVisibility' | null;

export interface IslandHeaderProps {
  onPlaySound?: (sound: 'slash' | 'bankaiStart' | 'click') => void;
}

function formatSpanishShortDate(dateIso: string): string {
  const parts = dateIso.split('-').map(Number);
  const dateObj =
    parts.length === 3 && parts.every((n) => !Number.isNaN(n))
      ? new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0)
      : new Date();

  const formatted = new Intl.DateTimeFormat('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(dateObj);

  // Limpia puntos/comas abreviados excesivos y capitaliza la primera letra
  const clean = formatted.replace(/[.,]/g, '');
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Subcomponente hoja aislado para el porcentaje de Reiatsu.
 * Solo se actualiza cuando cambia el entero 0..100.
 */
const ReiatsuPercentPill: React.FC = React.memo(() => {
  const auraMode = useGetsugaStore((s) => s.island.auraMode);
  const percent = useGetsugaStore((s) =>
    computeReiatsuPercent(
      s.tasks,
      s.stats.completedTasksArchivedToday,
      s.focus,
      s.island.auraMode
    )
  );

  const isBankai = auraMode === 'bankai';

  return (
    <span
      title={
        isBankai
          ? `Progreso Bankai: ${percent}%`
          : `Reiatsu diario (tareas completadas): ${percent}%`
      }
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium text-[#F8FAFC] tabular-nums ${
        isBankai
          ? 'border-[#E11D48]/45 bg-[#E11D48]/[0.12]'
          : 'border-[#00D2FF]/40 bg-[#00D2FF]/10'
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${isBankai ? 'bg-[#E11D48]' : 'bg-[#00D2FF]'}`}
      />
      <span>{percent}%</span>
    </span>
  );
});
ReiatsuPercentPill.displayName = 'ReiatsuPercentPill';

export const IslandHeader: React.FC<IslandHeaderProps> = React.memo(({ onPlaySound }) => {
  const dateStr = useGetsugaStore((s) => s.stats.date);
  const streak = useGetsugaStore((s) => s.stats.streak);
  const auraMode = useGetsugaStore((s) => s.island.auraMode);
  const isMuted = useGetsugaStore((s) => s.island.isMuted);
  const isCommandOpen = useGetsugaStore((s) => s.island.isCommandOpen);
  const commandShortcut = useGetsugaStore((s) => s.shortcuts.commandPalette);
  const visibilityShortcut = useGetsugaStore((s) => s.shortcuts.toggleVisibility);
  const isBankaiRunning = useGetsugaStore(
    (s) => s.island.auraMode === 'bankai' && s.focus.isActive && !s.focus.isPaused
  );

  const toggleMute = useGetsugaStore((s) => s.toggleMute);
  const setCommandOpen = useGetsugaStore((s) => s.setCommandOpen);
  const collapseIsland = useGetsugaStore((s) => s.collapseIsland);
  const setShortcuts = useGetsugaStore((s) => s.setShortcuts);
  const resetShortcuts = useGetsugaStore((s) => s.resetShortcuts);
  const exportBackupData = useGetsugaStore((s) => s.exportBackupData);
  const importBackupData = useGetsugaStore((s) => s.importBackupData);

  const prefersReducedMotion = useReducedMotion();

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [recordingTarget, setRecordingTarget] = useState<RecordingTarget>(null);
  const [shortcutError, setShortcutError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const isApplyingShortcutRef = useRef<boolean>(false);

  const shortDate = useMemo(() => formatSpanishShortDate(dateStr), [dateStr]);
  const isBankai = auraMode === 'bankai';
  const isDefaultShortcuts =
    commandShortcut === DEFAULT_SHORTCUTS.commandPalette &&
    visibilityShortcut === DEFAULT_SHORTCUTS.toggleVisibility;

  const showTransientFeedback = useCallback((text: string, isError = false) => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    setFeedback({ text, isError });
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
      feedbackTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  // Cierra el menú compacto de datos al hacer clic fuera de él
  useEffect(() => {
    if (!isMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isMenuOpen]);

  // Grabación interactiva de atajos en fase de captura con suspensión temporal en Rust
  useEffect(() => {
    if (recordingTarget === null) {
      return;
    }

    void setShortcutsSuspended(true);

    const handleCaptureKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (isApplyingShortcutRef.current) {
        return;
      }

      const captured = captureShortcutFromEvent(e);
      if (captured.isModifierOnly) {
        return;
      }

      if (captured.isCancel) {
        onPlaySound?.('click');
        setShortcutError(null);
        setRecordingTarget(null);
        return;
      }

      if (!captured.shortcut) {
        setShortcutError(captured.error ?? 'Combinación de teclas no válida');
        return;
      }

      const currentShortcuts = useGetsugaStore.getState().shortcuts;
      const nextShortcuts: ShortcutSettings =
        recordingTarget === 'commandPalette'
          ? { ...currentShortcuts, commandPalette: captured.shortcut }
          : { ...currentShortcuts, toggleVisibility: captured.shortcut };

      isApplyingShortcutRef.current = true;
      void updateGlobalShortcuts(
        nextShortcuts.commandPalette,
        nextShortcuts.toggleVisibility
      )
        .then((result) => {
          if (result.ok) {
            setShortcuts(nextShortcuts);
            setShortcutError(null);
            setRecordingTarget(null);
            onPlaySound?.('slash');
            showTransientFeedback(`Atajo actualizado: ${captured.shortcut}`);
          } else {
            setShortcutError(
              result.error ??
                `El atajo '${captured.shortcut}' está ocupado por otra aplicación`
            );
            setRecordingTarget(null);
          }
        })
        .finally(() => {
          isApplyingShortcutRef.current = false;
        });
    };

    window.addEventListener('keydown', handleCaptureKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleCaptureKeyDown, true);
      void setShortcutsSuspended(false);
    };
  }, [onPlaySound, recordingTarget, setShortcuts, showTransientFeedback]);

  const handleToggleMute = useCallback(() => {
    const wasMuted = useGetsugaStore.getState().island.isMuted;
    toggleMute();
    if (wasMuted) {
      onPlaySound?.('click');
    }
  }, [onPlaySound, toggleMute]);

  const handleToggleCommand = useCallback(() => {
    onPlaySound?.('click');
    setIsMenuOpen(false);
    setRecordingTarget(null);
    setShortcutError(null);
    setIsShortcutsOpen(false);
    setCommandOpen(!isCommandOpen);
  }, [isCommandOpen, onPlaySound, setCommandOpen]);

  const handleToggleShortcutsPanel = useCallback(() => {
    onPlaySound?.('click');
    setIsMenuOpen(false);
    setIsShortcutsOpen((prev) => {
      if (prev) {
        setRecordingTarget(null);
        setShortcutError(null);
      }
      return !prev;
    });
  }, [onPlaySound]);

  const handleStartRecording = useCallback(
    (target: Exclude<RecordingTarget, null>) => {
      onPlaySound?.('click');
      setShortcutError(null);
      setRecordingTarget((prev) => (prev === target ? null : target));
    },
    [onPlaySound]
  );

  const handleResetDefaultShortcuts = useCallback(async () => {
    if (isApplyingShortcutRef.current) return;
    onPlaySound?.('click');
    setRecordingTarget(null);
    setShortcutError(null);

    isApplyingShortcutRef.current = true;
    try {
      const result = await updateGlobalShortcuts(
        DEFAULT_SHORTCUTS.commandPalette,
        DEFAULT_SHORTCUTS.toggleVisibility
      );
      if (result.ok) {
        resetShortcuts();
        showTransientFeedback('Atajos restaurados por defecto');
      } else {
        setShortcutError(
          result.error ?? 'No se pudieron restaurar los atajos por defecto'
        );
      }
    } finally {
      isApplyingShortcutRef.current = false;
    }
  }, [onPlaySound, resetShortcuts, showTransientFeedback]);

  const handleCopyMarkdown = useCallback(async () => {
    onPlaySound?.('click');
    const ok = await copyDailyMarkdownToClipboard();
    setIsMenuOpen(false);
    if (ok) {
      showTransientFeedback('Resumen Markdown copiado');
    } else {
      showTransientFeedback('No se pudo acceder al portapapeles', true);
    }
  }, [onPlaySound, showTransientFeedback]);

  const handleExportJson = useCallback(() => {
    onPlaySound?.('click');
    const snapshot = exportBackupData();
    downloadBackupJson(snapshot);
    setIsMenuOpen(false);
    showTransientFeedback('Respaldo JSON descargado');
  }, [exportBackupData, onPlaySound, showTransientFeedback]);

  const handleTriggerImport = useCallback(() => {
    onPlaySound?.('click');
    fileInputRef.current?.click();
  }, [onPlaySound]);

  const handleHeaderDragPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (
      e.target instanceof Element &&
      e.target.closest('button, input, a, [role="menuitem"]')
    ) {
      return;
    }

    dragCleanupRef.current?.();
    const startX = e.clientX;
    const startY = e.clientY;

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      if (dragCleanupRef.current === cleanup) {
        dragCleanupRef.current = null;
      }
    };

    const onPointerMove = (moveEvent: PointerEvent) => {
      const dist = Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY);
      if (dist >= HEADER_DRAG_THRESHOLD_PX) {
        cleanup();
        setIsMenuOpen(false);
        setRecordingTarget(null);
        void startWindowDrag();
      }
    };

    const onPointerUp = () => {
      cleanup();
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }, []);

  const handleHideIsland = useCallback(() => {
    onPlaySound?.('click');
    setIsMenuOpen(false);
    setRecordingTarget(null);
    setShortcutError(null);
    setIsShortcutsOpen(false);
    collapseIsland();
    void hideIslandWindow();
  }, [collapseIsland, onPlaySound]);

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      try {
        const rawText = await file.text();
        const parsed = parseBackupJson(rawText);
        if (!parsed) {
          showTransientFeedback('Esquema JSON no válido', true);
          return;
        }
        const restored = importBackupData(parsed);
        setIsMenuOpen(false);
        if (restored) {
          const { shortcuts: nextShortcuts } = useGetsugaStore.getState();
          const shortcutSync = await updateGlobalShortcuts(
            nextShortcuts.commandPalette,
            nextShortcuts.toggleVisibility
          );
          if (!shortcutSync.ok) {
            const fallbackSync = await updateGlobalShortcuts(
              DEFAULT_SHORTCUTS.commandPalette,
              DEFAULT_SHORTCUTS.toggleVisibility
            );
            if (fallbackSync.ok) {
              resetShortcuts();
            }
          }
          onPlaySound?.('slash');
          showTransientFeedback('Respaldo restaurado correctamente');
        } else {
          showTransientFeedback('Error al restaurar datos', true);
        }
      } catch {
        showTransientFeedback('No se pudo leer el archivo JSON', true);
      }
    },
    [importBackupData, onPlaySound, resetShortcuts, showTransientFeedback]
  );

  return (
    <header className="relative flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-1">
        {/* Left: Drag Grip + Emblem + Spanish Short Date + Reiatsu % + Streak */}
        <div
          onPointerDown={handleHeaderDragPointerDown}
          title="Arrastra para mover Getsuga Desk"
          className="flex min-w-0 flex-1 cursor-grab select-none items-center gap-1 active:cursor-grabbing"
        >
          <GripVertical
            className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]/60 transition-colors hover:text-[#94A3B8]"
            aria-hidden="true"
          />

          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03]"
            aria-hidden="true"
          >
            {isBankai ? (
              <HollowBankaiEmblem className="h-4 w-4" />
            ) : (
              <ShinigamiEmblem className="h-4 w-4" />
            )}
          </span>

          <span className="min-w-0 truncate text-xs font-semibold tracking-tight text-[#F8FAFC] tabular-nums">
            {shortDate}
          </span>

          <ReiatsuPercentPill />

          <span
            title={`Racha diaria activa: ${streak} ${streak === 1 ? 'día' : 'días'}`}
            aria-label={`Racha actual: ${streak} ${streak === 1 ? 'día' : 'días'}`}
            className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
              streak > 0
                ? 'border-white/[0.12] bg-white/[0.05] text-[#F8FAFC]'
                : 'border-white/[0.06] bg-white/[0.02] text-[#94A3B8]'
            }`}
          >
            <ReiatsuStreakIcon
              className={`h-3 w-3 ${
                streak > 0 ? (isBankai ? 'text-[#E11D48]' : 'text-[#00D2FF]') : 'text-[#94A3B8]'
              }`}
            />
            <span>{streak}d</span>
          </span>
        </div>

        {/* Right: Command Palette, Shortcuts, Mute, Data Menu, Hide, Collapse (all >= 32x32px) */}
        <div ref={menuContainerRef} className="relative flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={handleToggleCommand}
            aria-label={
              isCommandOpen
                ? `Cerrar paleta de comandos (${commandShortcut})`
                : `Abrir paleta de comandos (${commandShortcut})`
            }
            aria-pressed={isCommandOpen}
            title={`Command Palette (${commandShortcut})`}
            className={`flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70 ${
              isCommandOpen
                ? 'border-[#00D2FF]/60 bg-[#00D2FF]/15 text-[#F8FAFC]'
                : 'border-white/[0.08] bg-white/[0.03] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleToggleShortcutsPanel}
            aria-label="Configurar atajos de teclado"
            aria-expanded={isShortcutsOpen}
            aria-pressed={isShortcutsOpen}
            title={`Atajos de teclado (${commandShortcut} · ${visibilityShortcut})`}
            className={`flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70 ${
              isShortcutsOpen
                ? 'border-[#00D2FF]/60 bg-[#00D2FF]/15 text-[#F8FAFC]'
                : 'border-white/[0.08] bg-white/[0.03] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={isMuted ? 'Activar efectos de sonido' : 'Silenciar efectos de sonido'}
            aria-pressed={isMuted}
            title={isMuted ? 'Sonido silenciado (clic para activar)' : 'Silenciar audio'}
            className={`flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70 ${
              isMuted
                ? 'border-[#E11D48]/45 bg-[#E11D48]/[0.12] text-[#F8FAFC]'
                : 'border-white/[0.08] bg-white/[0.03] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]'
            }`}
          >
            {isMuted ? (
              <VolumeX className="h-3.5 w-3.5 text-[#E11D48]" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onPlaySound?.('click');
              setIsMenuOpen((prev) => !prev);
            }}
            aria-label="Menú de exportación y respaldo de datos"
            aria-expanded={isMenuOpen}
            aria-haspopup="menu"
            title="Exportar / Importar / Copiar Markdown"
            className={`flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70 ${
              isMenuOpen
                ? 'border-[#00D2FF]/60 bg-[#00D2FF]/15 text-[#F8FAFC]'
                : 'border-white/[0.08] bg-white/[0.03] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]'
            }`}
          >
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-no-autopin="true"
            onClick={handleHideIsland}
            aria-label={`Ocultar burbuja (${visibilityShortcut} o icono de bandeja para mostrar)`}
            title={`Ocultar burbuja (${visibilityShortcut})`}
            className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#94A3B8] transition-colors hover:border-white/20 hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-no-autopin="true"
            onClick={() => {
              onPlaySound?.('click');
              setIsMenuOpen(false);
              setRecordingTarget(null);
              setShortcutError(null);
              setIsShortcutsOpen(false);
              collapseIsland();
            }}
            aria-label="Colapsar isla dinámica (Esc)"
            title="Colapsar isla (Esc)"
            className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#94A3B8] transition-colors hover:border-white/20 hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
          >
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {/* Hidden JSON file input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            tabIndex={-1}
            aria-hidden="true"
            className="hidden"
          />

          {/* Compact Accessible Data Menu Popover */}
          <AnimatePresence>
            {isMenuOpen && (
              <motion.div
                role="menu"
                aria-label="Opciones de respaldo y configuración"
                initial={{ opacity: 0, transform: 'translateY(-4px) scale(0.98)' }}
                animate={{ opacity: 1, transform: 'translateY(0px) scale(1)' }}
                exit={{ opacity: 0, transform: 'translateY(-4px) scale(0.98)' }}
                transition={
                  prefersReducedMotion || isBankaiRunning
                    ? { duration: 0.12 }
                    : { type: 'spring', stiffness: 420, damping: 32 }
                }
                className="absolute right-0 top-[38px] z-30 w-56 rounded-xl border border-white/[0.1] bg-[#09090B]/[0.96] p-1.5 shadow-island backdrop-blur-md"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleToggleShortcutsPanel}
                  aria-label="Abrir configuración de atajos de teclado"
                  className="flex min-h-[34px] min-w-[32px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
                >
                  <Keyboard className="h-3.5 w-3.5 shrink-0 text-[#00D2FF]" aria-hidden="true" />
                  <span>Atajos de teclado</span>
                </button>

                <div className="my-1 h-px bg-white/[0.06]" role="separator" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleCopyMarkdown}
                  aria-label="Copiar resumen diario en formato Markdown al portapapeles"
                  className="flex min-h-[34px] min-w-[32px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
                >
                  <ClipboardCopy className="h-3.5 w-3.5 shrink-0 text-[#00D2FF]" aria-hidden="true" />
                  <span>Copiar resumen Markdown</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportJson}
                  aria-label="Exportar respaldo completo en archivo JSON"
                  className="flex min-h-[34px] min-w-[32px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
                >
                  <Download className="h-3.5 w-3.5 shrink-0 text-[#00D2FF]" aria-hidden="true" />
                  <span>Exportar respaldo JSON</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleTriggerImport}
                  aria-label="Importar respaldo desde un archivo JSON"
                  className="flex min-h-[34px] min-w-[32px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" aria-hidden="true" />
                  <span>Importar respaldo JSON</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Panel Compacto de Atajos Globales Personalizables (Solo 2 atajos globales) */}
      <AnimatePresence>
        {isShortcutsOpen && (
          <motion.section
            aria-label="Atajos de Teclado"
            data-shortcut-recorder={recordingTarget !== null ? 'true' : undefined}
            initial={{ opacity: 0, transform: 'translateY(-4px)' }}
            animate={{ opacity: 1, transform: 'translateY(0px)' }}
            exit={{ opacity: 0, transform: 'translateY(-4px)' }}
            transition={
              prefersReducedMotion || isBankaiRunning
                ? { duration: 0.12 }
                : { type: 'spring', stiffness: 420, damping: 32 }
            }
            className="flex flex-col gap-2 rounded-xl border border-white/[0.1] bg-white/[0.03] p-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Keyboard className="h-3.5 w-3.5 text-[#00D2FF]" aria-hidden="true" />
                <span className="text-xs font-semibold text-[#F8FAFC]">
                  Atajos de Teclado
                </span>
              </div>

              <button
                type="button"
                onClick={handleResetDefaultShortcuts}
                disabled={isDefaultShortcuts && recordingTarget === null && shortcutError === null}
                aria-label="Restaurar atajos por defecto"
                className="inline-flex min-h-[32px] min-w-[32px] items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-[#94A3B8] transition-colors hover:border-white/20 hover:text-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
              >
                <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Restaurar por defecto</span>
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              {/* 1. Command Palette */}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-[#09090B]/60 px-2.5 py-1.5">
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-xs font-medium text-[#F8FAFC]">
                    Command Palette
                  </span>
                  <kbd className="mt-0.5 inline-flex w-fit items-center rounded border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#00D2FF] tabular-nums">
                    {commandShortcut}
                  </kbd>
                </div>

                <button
                  type="button"
                  data-shortcut-recorder={
                    recordingTarget === 'commandPalette' ? 'true' : undefined
                  }
                  onClick={() => handleStartRecording('commandPalette')}
                  aria-label={
                    recordingTarget === 'commandPalette'
                      ? 'Grabando atajo para Command Palette, pulsa teclas o Escape para cancelar'
                      : `Cambiar atajo de Command Palette (actualmente ${commandShortcut})`
                  }
                  aria-pressed={recordingTarget === 'commandPalette'}
                  className={`inline-flex min-h-[32px] min-w-[104px] shrink-0 items-center justify-center rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70 ${
                    recordingTarget === 'commandPalette'
                      ? 'border-[#00D2FF] bg-[#00D2FF]/20 text-[#F8FAFC]'
                      : 'border-white/[0.1] bg-white/[0.04] text-[#F8FAFC] hover:border-[#00D2FF]/50 hover:bg-[#00D2FF]/[0.12]'
                  }`}
                >
                  {recordingTarget === 'commandPalette' ? 'Pulsa teclas...' : 'Cambiar'}
                </button>
              </div>

              {/* 2. Ocultar / Mostrar */}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-[#09090B]/60 px-2.5 py-1.5">
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-xs font-medium text-[#F8FAFC]">
                    Ocultar / Mostrar
                  </span>
                  <kbd className="mt-0.5 inline-flex w-fit items-center rounded border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#00D2FF] tabular-nums">
                    {visibilityShortcut}
                  </kbd>
                </div>

                <button
                  type="button"
                  data-shortcut-recorder={
                    recordingTarget === 'toggleVisibility' ? 'true' : undefined
                  }
                  onClick={() => handleStartRecording('toggleVisibility')}
                  aria-label={
                    recordingTarget === 'toggleVisibility'
                      ? 'Grabando atajo para Ocultar o Mostrar, pulsa teclas o Escape para cancelar'
                      : `Cambiar atajo de Ocultar o Mostrar (actualmente ${visibilityShortcut})`
                  }
                  aria-pressed={recordingTarget === 'toggleVisibility'}
                  className={`inline-flex min-h-[32px] min-w-[104px] shrink-0 items-center justify-center rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70 ${
                    recordingTarget === 'toggleVisibility'
                      ? 'border-[#00D2FF] bg-[#00D2FF]/20 text-[#F8FAFC]'
                      : 'border-white/[0.1] bg-white/[0.04] text-[#F8FAFC] hover:border-[#00D2FF]/50 hover:bg-[#00D2FF]/[0.12]'
                  }`}
                >
                  {recordingTarget === 'toggleVisibility' ? 'Pulsa teclas...' : 'Cambiar'}
                </button>
              </div>
            </div>

            {shortcutError ? (
              <div
                role="alert"
                aria-live="assertive"
                className="flex items-center gap-1.5 rounded-lg border border-[#E11D48]/55 bg-[#E11D48]/[0.14] px-2.5 py-1.5 text-[11px] text-[#F8FAFC]"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#E11D48]" aria-hidden="true" />
                <span className="leading-snug">{shortcutError}</span>
              </div>
            ) : recordingTarget !== null ? (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-between gap-2 rounded-lg border border-[#00D2FF]/40 bg-[#00D2FF]/[0.08] px-2.5 py-1 text-[11px] text-[#94A3B8]"
              >
                <span className="truncate text-[#F8FAFC]">
                  Pulsa combinación (ej. Alt+Q, Ctrl+Alt+K, F8)
                </span>
                <span className="shrink-0 font-mono text-[10px] text-[#94A3B8]">
                  Esc cancela
                </span>
              </div>
            ) : null}
          </motion.section>
        )}
      </AnimatePresence>

      {/* Non-intrusive Feedback Pill for Copy / Export / Import / Shortcuts */}
      <AnimatePresence>
        {feedback && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, transform: 'translateY(-2px)' }}
            animate={{ opacity: 1, transform: 'translateY(0px)' }}
            exit={{ opacity: 0, transform: 'translateY(-2px)' }}
            transition={{ duration: 0.12 }}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
              feedback.isError
                ? 'border-[#E11D48]/50 bg-[#E11D48]/[0.12] text-[#F8FAFC]'
                : 'border-[#00D2FF]/45 bg-[#00D2FF]/10 text-[#F8FAFC]'
            }`}
          >
            <Check
              className={`h-3.5 w-3.5 shrink-0 ${
                feedback.isError ? 'text-[#E11D48]' : 'text-[#00D2FF]'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">{feedback.text}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
});

IslandHeader.displayName = 'IslandHeader';
