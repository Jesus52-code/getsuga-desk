import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Bell, CheckSquare, Flame } from 'lucide-react';
import type { IslandBounds, IslandTab } from '../../types/getsuga';
import { formatDurationMMSS, useGetsugaStore } from '../../store/useGetsugaStore';
import {
  setForceInteractive,
  startWindowDrag,
  updateIslandBounds,
} from '../../utils/tauriBridge';
import { FocusTab } from './FocusTab';
import { HollowBankaiEmblem, ShinigamiEmblem } from './GetsugaIcons';
import { IslandHeader } from './IslandHeader';
import { ReiatsuBar } from './ReiatsuBar';
import { RemindersTab } from './RemindersTab';
import { TasksTab } from './TasksTab';

const HOVER_ENTER_DELAY_MS = 180;
const HOVER_EXIT_DELAY_MS = 300;
const HIT_BOX_PADDING_PX = 8;
const DRAG_THRESHOLD_PX = 4;

const ISLAND_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
};

export interface DynamicIslandProps {
  commandSlot?: React.ReactNode;
  alertSlot?: React.ReactNode;
  hasActiveAlert?: boolean;
  onPlaySound?: (sound: 'slash' | 'bankaiStart' | 'click') => void;
}

function getCurrentHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/**
 * Subcomponente hoja aislado para el estado colapsado (Elemento #2 de Ley de Hick).
 * Se suscribe atómicamente a `focus.remainingMs` únicamente aquí para que `DynamicIsland`
 * y las listas de tareas/recordatorios JAMÁS se re-rendericen en los ticks del reloj.
 */
const TimerOrStatusReadout: React.FC = React.memo(() => {
  const isFocusActive = useGetsugaStore((s) => s.focus.isActive);
  const isFocusPaused = useGetsugaStore((s) => s.focus.isPaused);
  const focusPhase = useGetsugaStore((s) => s.focus.phase);
  const remainingMs = useGetsugaStore((s) => s.focus.remainingMs);
  const tasks = useGetsugaStore((s) => s.tasks);
  const reminders = useGetsugaStore((s) => s.reminders);
  const commandShortcut = useGetsugaStore((s) => s.shortcuts.commandPalette);

  const shikaiSummary = useMemo(() => {
    if (isFocusActive) return null;

    // 1. Recordatorio sonando actualmente
    const ringing = reminders.find((r) => r.ringing && !r.completed);
    if (ringing) {
      return { kind: 'reminder' as const, time: ringing.time, title: ringing.title };
    }

    // 2. Próximo recordatorio pendiente del día
    const pendingReminders = reminders.filter((r) => !r.completed);
    if (pendingReminders.length > 0) {
      const nowHHMM = getCurrentHHMM();
      const upcomingToday = pendingReminders.find((r) => r.time >= nowHHMM);
      const chosen = upcomingToday ?? pendingReminders[0];
      return { kind: 'reminder' as const, time: chosen.time, title: chosen.title };
    }

    // 3. Progreso de tareas X/Y
    if (tasks.length > 0) {
      let completed = 0;
      for (let i = 0; i < tasks.length; i += 1) {
        if (tasks[i].completed) completed += 1;
      }
      return { kind: 'tasks' as const, completed, total: tasks.length };
    }

    return { kind: 'idle' as const };
  }, [isFocusActive, reminders, tasks]);

  if (isFocusActive) {
    return (
      <span className="flex min-w-0 items-center justify-center gap-1.5 truncate text-xs text-[#F8FAFC] tabular-nums">
        <span className="shrink-0 font-mono font-semibold tracking-tight text-[#F8FAFC]">
          {formatDurationMMSS(remainingMs)}
        </span>
        <span className="min-w-0 truncate text-[11px] text-[#94A3B8]">
          {isFocusPaused ? 'Pausa' : focusPhase === 'focus' ? 'Bankai' : 'Descanso'}
        </span>
      </span>
    );
  }

  if (shikaiSummary?.kind === 'reminder') {
    return (
      <span className="flex min-w-0 items-center justify-center gap-1.5 truncate text-xs tabular-nums">
        <span className="shrink-0 font-mono font-semibold text-[#F8FAFC]">
          {shikaiSummary.time}
        </span>
        <span className="min-w-0 truncate text-[#94A3B8]">{shikaiSummary.title}</span>
      </span>
    );
  }

  if (shikaiSummary?.kind === 'tasks') {
    return (
      <span className="flex min-w-0 items-center justify-center gap-1 truncate text-xs font-medium text-[#F8FAFC] tabular-nums">
        <span>
          {shikaiSummary.completed}/{shikaiSummary.total}
        </span>
        <span className="font-normal text-[#94A3B8]">tareas</span>
      </span>
    );
  }

  return (
    <span className="flex min-w-0 items-center justify-center gap-1 truncate text-xs font-medium text-[#94A3B8]">
      <span>Getsuga</span>
      <span className="truncate text-[#F8FAFC]">· {commandShortcut}</span>
    </span>
  );
});
TimerOrStatusReadout.displayName = 'TimerOrStatusReadout';

interface TabDefinition {
  readonly id: IslandTab;
  readonly shortcut: '1' | '2' | '3';
  readonly label: string;
}

const TABS: readonly TabDefinition[] = [
  { id: 'focus', shortcut: '1', label: 'Enfoque' },
  { id: 'tasks', shortcut: '2', label: 'Tareas' },
  { id: 'reminders', shortcut: '3', label: 'Recordatorios' },
];

export const DynamicIsland: React.FC<DynamicIslandProps> = ({
  commandSlot,
  alertSlot,
  hasActiveAlert = false,
  onPlaySound,
}) => {
  // Selectores estrictamente atómicos primitivos: cero suscripción a `focus.remainingMs`
  const isExpanded = useGetsugaStore((s) => s.island.isExpanded);
  const isPinned = useGetsugaStore((s) => s.island.isPinned);
  const isCommandOpen = useGetsugaStore((s) => s.island.isCommandOpen);
  const activeTab = useGetsugaStore((s) => s.island.activeTab);
  const auraMode = useGetsugaStore((s) => s.island.auraMode);
  const visibilityShortcut = useGetsugaStore((s) => s.shortcuts.toggleVisibility);
  const isBankaiRunning = useGetsugaStore(
    (s) => s.island.auraMode === 'bankai' && s.focus.isActive && !s.focus.isPaused
  );
  const pendingTasksCount = useGetsugaStore((s) =>
    s.tasks.reduce((acc, t) => acc + (t.completed ? 0 : 1), 0)
  );
  const pendingRemindersCount = useGetsugaStore((s) =>
    s.reminders.reduce((acc, r) => acc + (r.completed ? 0 : 1), 0)
  );

  const setExpanded = useGetsugaStore((s) => s.setExpanded);
  const setPinned = useGetsugaStore((s) => s.setPinned);
  const collapseIsland = useGetsugaStore((s) => s.collapseIsland);
  const setCommandOpen = useGetsugaStore((s) => s.setCommandOpen);
  const setActiveTab = useGetsugaStore((s) => s.setActiveTab);

  const prefersReducedMotion = useReducedMotion();

  const cardRef = useRef<HTMLDivElement | null>(null);
  const hoverEnterTimerRef = useRef<number | null>(null);
  const hoverExitTimerRef = useRef<number | null>(null);
  const settleBoundsTimerRef = useRef<number | null>(null);
  const rafBoundsRef = useRef<number | null>(null);
  const hasActiveAlertRef = useRef<boolean>(hasActiveAlert);
  const didDragRef = useRef<boolean>(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const suppressHoverUntilRef = useRef<number>(0);

  hasActiveAlertRef.current = hasActiveAlert;

  const clearHoverTimers = useCallback(() => {
    if (hoverEnterTimerRef.current !== null) {
      window.clearTimeout(hoverEnterTimerRef.current);
      hoverEnterTimerRef.current = null;
    }
    if (hoverExitTimerRef.current !== null) {
      window.clearTimeout(hoverExitTimerRef.current);
      hoverExitTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearHoverTimers();
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      if (settleBoundsTimerRef.current !== null) {
        window.clearTimeout(settleBoundsTimerRef.current);
      }
      if (rafBoundsRef.current !== null) {
        window.cancelAnimationFrame(rafBoundsRef.current);
      }
    };
  }, [clearHoverTimers]);

  // Sincronización de `force_interactive` hacia Tauri Rust
  const forceInteractive = Boolean(isPinned || isCommandOpen || hasActiveAlert);
  useEffect(() => {
    void setForceInteractive(forceInteractive);
  }, [forceInteractive]);

  // Auto-expansión inmediata si entra una alerta activa
  useEffect(() => {
    if (hasActiveAlert) {
      clearHoverTimers();
      setExpanded(true);
      setPinned(true);
    }
  }, [clearHoverTimers, hasActiveAlert, setExpanded, setPinned]);

  // Medición precisa del bounding box (+8px de margen táctil/cursor) hacia Tauri
  const measureAndPushBounds = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const bounds: IslandBounds = {
      x: Math.max(0, rect.left - HIT_BOX_PADDING_PX),
      y: Math.max(0, rect.top - HIT_BOX_PADDING_PX),
      width: rect.width + HIT_BOX_PADDING_PX * 2,
      height: rect.height + HIT_BOX_PADDING_PX * 2,
    };
    void updateIslandBounds(bounds);
  }, []);

  const scheduleBoundsUpdate = useCallback(() => {
    if (rafBoundsRef.current !== null) {
      window.cancelAnimationFrame(rafBoundsRef.current);
    }
    rafBoundsRef.current = window.requestAnimationFrame(() => {
      rafBoundsRef.current = null;
      measureAndPushBounds();
    });
  }, [measureAndPushBounds]);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;

    scheduleBoundsUpdate();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        scheduleBoundsUpdate();
      });
      observer.observe(el);
    }

    window.addEventListener('resize', scheduleBoundsUpdate);

    // Segunda medición tras asentarse la transición spring GPU
    if (settleBoundsTimerRef.current !== null) {
      window.clearTimeout(settleBoundsTimerRef.current);
    }
    settleBoundsTimerRef.current = window.setTimeout(() => {
      measureAndPushBounds();
      settleBoundsTimerRef.current = null;
    }, 320);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', scheduleBoundsUpdate);
    };
  }, [
    activeTab,
    hasActiveAlert,
    isCommandOpen,
    isExpanded,
    isPinned,
    measureAndPushBounds,
    scheduleBoundsUpdate,
  ]);

  // Clic fuera de la isla desancla y colapsa suavemente (si no hay alerta crítica activa)
  useEffect(() => {
    if (!isExpanded && !isPinned && !isCommandOpen) return;

    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (hasActiveAlertRef.current) return;
      const target = event.target as Node | null;
      if (cardRef.current && target && !cardRef.current.contains(target)) {
        clearHoverTimers();
        setCommandOpen(false);
        collapseIsland();
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [clearHoverTimers, collapseIsland, isCommandOpen, isExpanded, isPinned, setCommandOpen]);

  // Hover Intent: 180ms entrada / 300ms salida
  const handleMouseEnter = useCallback(() => {
    if (hoverExitTimerRef.current !== null) {
      window.clearTimeout(hoverExitTimerRef.current);
      hoverExitTimerRef.current = null;
    }
    if (Date.now() < suppressHoverUntilRef.current) {
      return;
    }
    if (!useGetsugaStore.getState().island.isExpanded && hoverEnterTimerRef.current === null) {
      hoverEnterTimerRef.current = window.setTimeout(() => {
        hoverEnterTimerRef.current = null;
        if (Date.now() < suppressHoverUntilRef.current) {
          return;
        }
        useGetsugaStore.getState().setExpanded(true);
      }, HOVER_ENTER_DELAY_MS);
    }
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (hoverEnterTimerRef.current !== null) {
      window.clearTimeout(hoverEnterTimerRef.current);
      hoverEnterTimerRef.current = null;
    }
    if (hoverExitTimerRef.current !== null) {
      window.clearTimeout(hoverExitTimerRef.current);
    }
    hoverExitTimerRef.current = window.setTimeout(() => {
      hoverExitTimerRef.current = null;
      const { island } = useGetsugaStore.getState();
      if (!island.isPinned && !island.isCommandOpen && !hasActiveAlertRef.current) {
        useGetsugaStore.getState().setExpanded(false);
      }
    }, HOVER_EXIT_DELAY_MS);
  }, []);

  // Fijar (pin) al hacer clic dentro de la isla expandida o enfocar un campo editable
  const handleExpandedPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.target instanceof Element && e.target.closest('[data-no-autopin="true"]')) {
        return;
      }
      if (!useGetsugaStore.getState().island.isPinned) {
        setPinned(true);
      }
    },
    [setPinned]
  );

  const handleFocusCapture = useCallback(
    (e: React.FocusEvent<HTMLDivElement>) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        if (!useGetsugaStore.getState().island.isPinned) {
          setPinned(true);
        }
      }
    },
    [setPinned]
  );

  const handleCollapsedPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;

      dragCleanupRef.current?.();
      didDragRef.current = false;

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
        if (dist >= DRAG_THRESHOLD_PX) {
          cleanup();
          clearHoverTimers();
          didDragRef.current = true;
          suppressHoverUntilRef.current = Date.now() + 450;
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
    },
    [clearHoverTimers]
  );

  const handleCollapsedActivate = useCallback(() => {
    if (didDragRef.current) {
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 0);
      return;
    }
    clearHoverTimers();
    onPlaySound?.('click');
    setExpanded(true);
    setPinned(true);
  }, [clearHoverTimers, onPlaySound, setExpanded, setPinned]);

  const handleTabSelect = useCallback(
    (tab: IslandTab) => {
      onPlaySound?.('click');
      setPinned(true);
      setActiveTab(tab);
    },
    [onPlaySound, setActiveTab, setPinned]
  );

  const isBankai = auraMode === 'bankai';
  const suppressSecondaryMotion = Boolean(prefersReducedMotion || isBankaiRunning);
  const transitionConfig = suppressSecondaryMotion ? { duration: 0.12 } : ISLAND_SPRING;

  return (
    <div className="pointer-events-none flex w-full justify-center px-2 pt-2">
      <div
        ref={cardRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocusCapture={handleFocusCapture}
        className="pointer-events-auto relative"
      >
        {/* Respiración lenta (4s) exclusiva de opacidad en Modo Bankai activo */}
        {isBankai && isBankaiRunning && !prefersReducedMotion && (
          <div
            aria-hidden="true"
            className="getsuga-bankai-breath pointer-events-none absolute -inset-1 rounded-[inherit] bg-[#E11D48]/25 blur-md"
          />
        )}

        {!isExpanded ? (
          /* =====================================================================
           * ESTADO COLAPSADO (~220x36px, Ley de Hick: máximo 3 elementos visibles)
           * 1. Emblema SVG (Shinigami / Bankai)
           * 2. TimerOrStatusReadout (MM:SS Bankai | Próximo recordatorio / X/Y tareas)
           * 3. Barra de Reiatsu inferior de 2px (scaleX en GPU)
           * ===================================================================== */
          <motion.button
            key="island-collapsed"
            type="button"
            onPointerDown={handleCollapsedPointerDown}
            onClick={handleCollapsedActivate}
            title={`Arrastra para mover · Clic para expandir · ${visibilityShortcut} para ocultar`}
            aria-label="Expandir Getsuga Desk Dynamic Island"
            aria-expanded={false}
            initial={
              suppressSecondaryMotion
                ? { opacity: 0.9 }
                : { opacity: 0.85, transform: 'translateY(-2px) scale(0.96)' }
            }
            animate={
              suppressSecondaryMotion
                ? { opacity: 1 }
                : { opacity: 1, transform: 'translateY(0px) scale(1)' }
            }
            transition={transitionConfig}
            className={`relative flex h-[36px] min-h-[36px] w-[224px] min-w-[220px] max-w-[260px] cursor-grab select-none items-center justify-center gap-2 overflow-hidden rounded-full border bg-[#09090B]/[0.88] px-4 text-center text-[#F8FAFC] backdrop-blur-md active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/75 ${
              isBankai
                ? 'border-[#E11D48]/50 shadow-aura-bankai'
                : 'border-white/[0.08] shadow-island hover:border-[#00D2FF]/35'
            }`}
          >
            {/* Elemento 1: Emblema SVG */}
            <span className="flex shrink-0 items-center justify-center" aria-hidden="true">
              {isBankai ? (
                <HollowBankaiEmblem className="h-4 w-4" />
              ) : (
                <ShinigamiEmblem className="h-4 w-4" />
              )}
            </span>

            {/* Elemento 2: Indicador principal aislado centrado */}
            <div className="flex min-w-0 items-center justify-center truncate">
              <TimerOrStatusReadout />
            </div>

            {/* Elemento 3: Barra de Reiatsu de 2px en borde inferior */}
            <ReiatsuBar className="absolute bottom-0 left-0 right-0" />
          </motion.button>
        ) : (
          /* =====================================================================
           * ESTADO EXPANDIDO (~420px ancho, Superficie Obsidiana WCAG AA)
           * ===================================================================== */
          <motion.div
            key="island-expanded"
            role="dialog"
            aria-label="Panel principal Getsuga Desk"
            onPointerDown={handleExpandedPointerDown}
            initial={
              suppressSecondaryMotion
                ? { opacity: 0.92 }
                : { opacity: 0, transform: 'translateY(-6px) scale(0.96)' }
            }
            animate={
              suppressSecondaryMotion
                ? { opacity: 1 }
                : { opacity: 1, transform: 'translateY(0px) scale(1)' }
            }
            transition={transitionConfig}
            className={`relative flex w-[420px] max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-2xl border bg-[#09090B]/[0.88] text-[#F8FAFC] backdrop-blur-md ${
              isBankai
                ? 'border-[#E11D48]/45 shadow-aura-bankai'
                : 'border-white/[0.08] shadow-aura-shikai'
            }`}
          >
            <div className="flex flex-col gap-2.5 p-3.5 pb-4">
              {/* Slot Superior de Alertas Críticas (Recordatorios sonando / Fin Bankai) */}
              {alertSlot && <div className="w-full">{alertSlot}</div>}

              {/* Cabecera Diaria */}
              <IslandHeader onPlaySound={onPlaySound} />

              {/* Vista Prominente de Command Palette o Navegación de 3 Pestañas */}
              {isCommandOpen && commandSlot ? (
                <div className="w-full">{commandSlot}</div>
              ) : (
                <>
                  {/* Navegación de 3 Pestañas (Atajos 1, 2, 3) */}
                  <div
                    role="tablist"
                    aria-label="Módulos de productividad"
                    className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-white/[0.025] p-1"
                  >
                    {TABS.map((tab) => {
                      const isSelected = activeTab === tab.id;
                      const badgeCount =
                        tab.id === 'tasks'
                          ? pendingTasksCount
                          : tab.id === 'reminders'
                          ? pendingRemindersCount
                          : 0;

                      return (
                        <button
                          key={tab.id}
                          id={`getsuga-tab-${tab.id}`}
                          type="button"
                          role="tab"
                          aria-selected={isSelected}
                          aria-controls={`getsuga-panel-${tab.id}`}
                          aria-label={`${tab.label} (atajo tecla ${tab.shortcut})`}
                          onClick={() => handleTabSelect(tab.id)}
                          className={`relative flex min-h-[32px] min-w-[32px] items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70 ${
                            isSelected
                              ? 'text-[#F8FAFC]'
                              : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                          }`}
                        >
                          {isSelected && (
                            <motion.span
                              layoutId={
                                suppressSecondaryMotion ? undefined : 'getsuga-active-tab-pill'
                              }
                              aria-hidden="true"
                              transition={transitionConfig}
                              className={`pointer-events-none absolute inset-0 rounded-lg border ${
                                tab.id === 'focus' && isBankai
                                  ? 'border-[#E11D48]/55 bg-[#E11D48]/[0.16]'
                                  : 'border-[#00D2FF]/45 bg-white/[0.07]'
                              }`}
                            />
                          )}

                          <span className="relative z-10 flex items-center gap-1.5 truncate">
                            {tab.id === 'focus' && (
                              <Flame
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  isSelected
                                    ? isBankai
                                      ? 'text-[#E11D48]'
                                      : 'text-[#00D2FF]'
                                    : 'text-[#94A3B8]'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                            {tab.id === 'tasks' && (
                              <CheckSquare
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  isSelected ? 'text-[#00D2FF]' : 'text-[#94A3B8]'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                            {tab.id === 'reminders' && (
                              <Bell
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  isSelected ? 'text-[#00D2FF]' : 'text-[#94A3B8]'
                                }`}
                                aria-hidden="true"
                              />
                            )}

                            <span className="truncate">{tab.label}</span>

                            {badgeCount > 0 && (
                              <span className="rounded bg-white/[0.09] px-1 py-0.5 text-[10px] font-semibold text-[#F8FAFC] tabular-nums">
                                {badgeCount}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Panel Activo */}
                  <div
                    id={`getsuga-panel-${activeTab}`}
                    role="tabpanel"
                    aria-labelledby={`getsuga-tab-${activeTab}`}
                    className="w-full"
                  >
                    {activeTab === 'focus' && <FocusTab onPlaySound={onPlaySound} />}
                    {activeTab === 'tasks' && <TasksTab onPlaySound={onPlaySound} />}
                    {activeTab === 'reminders' && <RemindersTab onPlaySound={onPlaySound} />}
                  </div>
                </>
              )}
            </div>

            {/* Barra de Reiatsu inferior continua de 2px */}
            <ReiatsuBar />
          </motion.div>
        )}
      </div>
    </div>
  );
};

DynamicIsland.displayName = 'DynamicIsland';
