import React, { useCallback, useEffect, useState } from 'react';
import { Flame, Pause, Play, RotateCcw, SkipForward, SlidersHorizontal, Square } from 'lucide-react';
import { formatDurationMMSS, useGetsugaStore } from '../../store/useGetsugaStore';
import { HollowBankaiEmblem, ShinigamiEmblem } from './GetsugaIcons';

export interface FocusTabProps {
  onPlaySound?: (sound: 'slash' | 'bankaiStart' | 'click') => void;
}

/**
 * Subcomponente aislado para la cuenta regresiva MM:SS y barra GPU del bloque activo.
 * Aísla las actualizaciones de `focus.remainingMs` para no re-renderizar los controles ni presets.
 */
const FocusCountdownDisplay: React.FC = React.memo(() => {
  const remainingMs = useGetsugaStore((s) => s.focus.remainingMs);
  const durationMs = useGetsugaStore((s) => s.focus.durationMs);
  const phase = useGetsugaStore((s) => s.focus.phase);
  const isActive = useGetsugaStore((s) => s.focus.isActive);
  const isPaused = useGetsugaStore((s) => s.focus.isPaused);

  const formatted = formatDurationMMSS(remainingMs);
  const elapsedRatio =
    durationMs > 0
      ? Math.min(1, Math.max(0, (durationMs - Math.max(0, remainingMs)) / durationMs))
      : 0;
  const isFocusPhase = phase === 'focus';

  return (
    <div className="flex flex-col items-center rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 py-3.5">
      <div className="flex items-center gap-2">
        {isFocusPhase ? (
          <HollowBankaiEmblem className="h-4 w-4" />
        ) : (
          <ShinigamiEmblem className="h-4 w-4" />
        )}
        <span
          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold text-[#F8FAFC] ${
            isFocusPhase
              ? 'border-[#E11D48]/50 bg-[#E11D48]/[0.14]'
              : 'border-[#00D2FF]/50 bg-[#00D2FF]/[0.14]'
          }`}
        >
          {!isActive
            ? 'Listo para Bankai'
            : isPaused
            ? `${isFocusPhase ? 'Modo Bankai' : 'Descanso'} · En pausa`
            : isFocusPhase
            ? 'Modo Bankai · Enfoque profundo'
            : 'Fase Shikai · Descanso activo'}
        </span>
      </div>

      <div
        aria-live="off"
        className="mt-2 font-mono text-3xl font-bold tracking-tight text-[#F8FAFC] tabular-nums"
      >
        {formatted}
      </div>

      {/* Progreso GPU exclusivo con scaleX */}
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
        <div
          style={{
            transformOrigin: 'left center',
            transform: `scaleX(${isActive ? elapsedRatio : 0})`,
          }}
          className={`h-full w-full transition-transform duration-150 ease-out will-change-transform ${
            isFocusPhase
              ? 'bg-gradient-to-r from-[#E11D48] to-[#FF003C]'
              : 'bg-gradient-to-r from-[#00A8CC] to-[#00D2FF]'
          }`}
        />
      </div>
    </div>
  );
});
FocusCountdownDisplay.displayName = 'FocusCountdownDisplay';

export const FocusTab: React.FC<FocusTabProps> = React.memo(({ onPlaySound }) => {
  const isActive = useGetsugaStore((s) => s.focus.isActive);
  const isPaused = useGetsugaStore((s) => s.focus.isPaused);
  const phase = useGetsugaStore((s) => s.focus.phase);
  const focusMinutes = useGetsugaStore((s) => s.focus.focusMinutes);
  const breakMinutes = useGetsugaStore((s) => s.focus.breakMinutes);
  const focusedMinutesToday = useGetsugaStore((s) => s.stats.focusedMinutesToday);

  const startFocus = useGetsugaStore((s) => s.startFocus);
  const pauseFocus = useGetsugaStore((s) => s.pauseFocus);
  const resumeFocus = useGetsugaStore((s) => s.resumeFocus);
  const resetFocus = useGetsugaStore((s) => s.resetFocus);
  const stopFocus = useGetsugaStore((s) => s.stopFocus);
  const skipFocusPhase = useGetsugaStore((s) => s.skipFocusPhase);
  const setCustomFocusPreset = useGetsugaStore((s) => s.setCustomFocusPreset);

  const isPreset25 = focusMinutes === 25 && breakMinutes === 5;
  const isPreset50 = focusMinutes === 50 && breakMinutes === 10;

  const [showCustom, setShowCustom] = useState<boolean>(!isPreset25 && !isPreset50);
  const [customFocusInput, setCustomFocusInput] = useState<string>(String(focusMinutes));
  const [customBreakInput, setCustomBreakInput] = useState<string>(String(breakMinutes));

  useEffect(() => {
    setCustomFocusInput(String(focusMinutes));
    setCustomBreakInput(String(breakMinutes));
  }, [focusMinutes, breakMinutes]);

  const handleSelectPreset = useCallback(
    (fMin: number, bMin: number) => {
      onPlaySound?.('click');
      setShowCustom(false);
      setCustomFocusPreset(fMin, bMin);
    },
    [onPlaySound, setCustomFocusPreset]
  );

  const applyCustomValues = useCallback(
    (rawFocus: string, rawBreak: string) => {
      const parsedF = Math.min(180, Math.max(1, Math.round(Number(rawFocus) || 25)));
      const parsedB = Math.min(60, Math.max(1, Math.round(Number(rawBreak) || 5)));
      setCustomFocusInput(String(parsedF));
      setCustomBreakInput(String(parsedB));
      setCustomFocusPreset(parsedF, parsedB);
      return { parsedF, parsedB };
    },
    [setCustomFocusPreset]
  );

  const handleStartBankai = useCallback(() => {
    if (showCustom) {
      const { parsedF, parsedB } = applyCustomValues(customFocusInput, customBreakInput);
      onPlaySound?.('bankaiStart');
      startFocus(parsedF, parsedB);
      return;
    }
    onPlaySound?.('bankaiStart');
    startFocus(focusMinutes, breakMinutes);
  }, [
    applyCustomValues,
    breakMinutes,
    customBreakInput,
    customFocusInput,
    focusMinutes,
    onPlaySound,
    showCustom,
    startFocus,
  ]);

  const handleTogglePause = useCallback(() => {
    onPlaySound?.('click');
    if (isPaused) {
      resumeFocus();
    } else {
      pauseFocus();
    }
  }, [isPaused, onPlaySound, pauseFocus, resumeFocus]);

  return (
    <section aria-label="Temporizador Time Focus Modo Bankai" className="flex flex-col gap-2.5">
      <FocusCountdownDisplay />

      {/* Presets Rápidos (25/5, 50/10, Personalizado) */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => handleSelectPreset(25, 5)}
          aria-label="Seleccionar preset Pomodoro 25 minutos enfoque y 5 descanso"
          aria-pressed={isPreset25 && !showCustom}
          className={`flex min-h-[34px] min-w-[32px] flex-col items-center justify-center rounded-lg border px-2 py-1 text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70 ${
            isPreset25 && !showCustom
              ? 'border-[#E11D48]/60 bg-[#E11D48]/[0.14] text-[#F8FAFC]'
              : 'border-white/[0.08] bg-white/[0.03] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]'
          }`}
        >
          <span className="font-semibold text-[#F8FAFC]">25 / 5</span>
          <span className="text-[10px] text-[#94A3B8]">Pomodoro</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectPreset(50, 10)}
          aria-label="Seleccionar preset Deep Work 50 minutos enfoque y 10 descanso"
          aria-pressed={isPreset50 && !showCustom}
          className={`flex min-h-[34px] min-w-[32px] flex-col items-center justify-center rounded-lg border px-2 py-1 text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70 ${
            isPreset50 && !showCustom
              ? 'border-[#E11D48]/60 bg-[#E11D48]/[0.14] text-[#F8FAFC]'
              : 'border-white/[0.08] bg-white/[0.03] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]'
          }`}
        >
          <span className="font-semibold text-[#F8FAFC]">50 / 10</span>
          <span className="text-[10px] text-[#94A3B8]">Deep Work</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onPlaySound?.('click');
            setShowCustom((prev) => !prev);
          }}
          aria-label="Configurar tiempos personalizados de enfoque y descanso"
          aria-expanded={showCustom}
          className={`flex min-h-[34px] min-w-[32px] flex-col items-center justify-center rounded-lg border px-2 py-1 text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70 ${
            showCustom || (!isPreset25 && !isPreset50)
              ? 'border-[#00D2FF]/60 bg-[#00D2FF]/[0.14] text-[#F8FAFC]'
              : 'border-white/[0.08] bg-white/[0.03] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]'
          }`}
        >
          <span className="inline-flex items-center gap-1 font-semibold text-[#F8FAFC]">
            <SlidersHorizontal className="h-3 w-3 text-[#00D2FF]" aria-hidden="true" />
            {!isPreset25 && !isPreset50 ? `${focusMinutes}/${breakMinutes}` : 'Custom'}
          </span>
          <span className="text-[10px] text-[#94A3B8]">1–180 min</span>
        </button>
      </div>

      {/* Selector Personalizado */}
      {showCustom && (
        <div className="flex items-end gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] p-2.5">
          <label className="flex flex-1 flex-col gap-1 text-[11px] text-[#94A3B8]">
            <span>Enfoque (min)</span>
            <input
              type="number"
              min={1}
              max={180}
              value={customFocusInput}
              onChange={(e) => setCustomFocusInput(e.target.value)}
              onBlur={() => applyCustomValues(customFocusInput, customBreakInput)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  applyCustomValues(customFocusInput, customBreakInput);
                }
              }}
              aria-label="Minutos de enfoque (1 a 180)"
              className="h-8 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-2 text-xs font-semibold text-[#F8FAFC] tabular-nums outline-none focus:border-[#00D2FF]/60 focus-visible:ring-2 focus-visible:ring-[#00D2FF]/50"
            />
          </label>

          <label className="flex flex-1 flex-col gap-1 text-[11px] text-[#94A3B8]">
            <span>Descanso (min)</span>
            <input
              type="number"
              min={1}
              max={60}
              value={customBreakInput}
              onChange={(e) => setCustomBreakInput(e.target.value)}
              onBlur={() => applyCustomValues(customFocusInput, customBreakInput)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  applyCustomValues(customFocusInput, customBreakInput);
                }
              }}
              aria-label="Minutos de descanso (1 a 60)"
              className="h-8 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-2 text-xs font-semibold text-[#F8FAFC] tabular-nums outline-none focus:border-[#00D2FF]/60 focus-visible:ring-2 focus-visible:ring-[#00D2FF]/50"
            />
          </label>

          <button
            type="button"
            onClick={() => {
              onPlaySound?.('click');
              applyCustomValues(customFocusInput, customBreakInput);
              setShowCustom(false);
            }}
            aria-label="Guardar preset personalizado"
            className="flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-md border border-[#00D2FF]/50 bg-[#00D2FF]/15 px-3 text-xs font-semibold text-[#F8FAFC] transition-colors hover:bg-[#00D2FF]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
          >
            Fijar
          </button>
        </div>
      )}

      {/* Controles Principales */}
      {!isActive ? (
        <button
          type="button"
          data-no-autopin="true"
          onClick={handleStartBankai}
          aria-label={`Activar Modo Bankai por ${focusMinutes} minutos`}
          className="flex min-h-[38px] min-w-[32px] w-full items-center justify-center gap-2 rounded-xl border border-[#E11D48]/70 bg-[#E11D48]/20 px-4 py-2 text-xs font-semibold text-[#F8FAFC] tabular-nums transition-colors hover:border-[#E11D48] hover:bg-[#E11D48]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]/70"
        >
          <Flame className="h-4 w-4 text-[#E11D48]" aria-hidden="true" />
          <span>Activar Modo Bankai ({focusMinutes} min)</span>
        </button>
      ) : (
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={handleTogglePause}
            aria-label={isPaused ? 'Reanudar sesión de enfoque' : 'Pausar sesión de enfoque'}
            className="col-span-2 flex min-h-[34px] min-w-[32px] items-center justify-center gap-1.5 rounded-lg border border-[#E11D48]/55 bg-[#E11D48]/[0.16] px-3 text-xs font-semibold text-[#F8FAFC] transition-colors hover:bg-[#E11D48]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]/70"
          >
            {isPaused ? (
              <>
                <Play className="h-3.5 w-3.5 text-[#F8FAFC]" aria-hidden="true" />
                <span>Reanudar</span>
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5 text-[#F8FAFC]" aria-hidden="true" />
                <span>Pausar</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onPlaySound?.('click');
              resetFocus();
            }}
            aria-label="Reiniciar bloque actual"
            title="Reiniciar bloque"
            className="flex min-h-[34px] min-w-[32px] items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#94A3B8] transition-colors hover:border-white/20 hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onPlaySound?.('click');
                skipFocusPhase();
              }}
              aria-label={
                phase === 'focus' ? 'Saltar a fase de descanso' : 'Saltar a bloque de enfoque'
              }
              title={phase === 'focus' ? 'Saltar a Descanso' : 'Saltar a Enfoque'}
              className="flex min-h-[34px] min-w-[32px] flex-1 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#94A3B8] transition-colors hover:border-white/20 hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
            >
              <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                onPlaySound?.('click');
                stopFocus();
              }}
              aria-label="Cancelar y salir del Modo Bankai"
              title="Cancelar sesión"
              className="flex min-h-[34px] min-w-[32px] flex-1 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#94A3B8] transition-colors hover:border-[#E11D48]/50 hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]/70"
            >
              <Square className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Resumen de minutos Bankai acumulados hoy */}
      <div className="flex items-center justify-between px-1 text-[11px] text-[#94A3B8] tabular-nums">
        <span>Energía concentrada hoy</span>
        <span className="font-semibold text-[#F8FAFC]">{focusedMinutesToday} min</span>
      </div>
    </section>
  );
});

FocusTab.displayName = 'FocusTab';
