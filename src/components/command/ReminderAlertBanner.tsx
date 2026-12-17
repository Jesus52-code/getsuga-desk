import React, { memo, useCallback, useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { BellRing, Check, Clock, Coffee, Flame, X } from 'lucide-react';
import type { Reminder } from '../../types/getsuga';
import { useGetsugaStore } from '../../store/useGetsugaStore';
import { audioEngine } from '../../utils/audio';

interface RingingReminderCardProps {
  readonly reminder: Reminder;
  readonly prefersReducedMotion: boolean;
  readonly onComplete: (id: string) => void;
  readonly onSnooze: (id: string) => void;
}

const RingingReminderCard: React.FC<RingingReminderCardProps> = memo(
  function RingingReminderCard({
    reminder,
    prefersReducedMotion,
    onComplete,
    onSnooze,
  }) {
    return (
      <motion.div
        role="alert"
        aria-live="assertive"
        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.99 }}
        animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.99 }}
        transition={
          prefersReducedMotion
            ? { duration: 0.12 }
            : { type: 'spring', stiffness: 420, damping: 32 }
        }
        className="relative overflow-hidden rounded-xl border border-[#E11D48] bg-[#09090B]/[0.88] p-3 text-[#F8FAFC] backdrop-blur-md"
      >
        {/* Subtle GPU-only pulse border accent */}
        {!prefersReducedMotion && (
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-xl border border-[#FF003C]"
            initial={{ opacity: 0.55 }}
            animate={{ opacity: [0.55, 0.12, 0.55] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}

        <div className="relative flex flex-col gap-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E11D48]/60 bg-[#E11D48]/15 text-[#E11D48]"
              >
                <BellRing className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="rounded border border-[#E11D48]/60 bg-[#E11D48]/15 px-1.5 py-0.5 text-[11px] font-semibold text-[#F8FAFC] tabular-nums">
                    {reminder.time}
                  </span>
                  <span className="text-[11px] font-medium text-[#94A3B8]">
                    Recordatorio activo
                  </span>
                </div>
                <p className="mt-0.5 truncate text-sm font-medium text-[#F8FAFC]">
                  {reminder.title}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => onSnooze(reminder.id)}
              aria-label={`Posponer 10 minutos: ${reminder.title}`}
              className="inline-flex min-h-[32px] min-w-[32px] items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-[#94A3B8] tabular-nums transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/60"
            >
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Posponer 10 min
            </button>

            <button
              type="button"
              onClick={() => onComplete(reminder.id)}
              aria-label={`Marcar recordatorio como hecho: ${reminder.title}`}
              className="inline-flex min-h-[32px] min-w-[32px] items-center gap-1.5 rounded-lg border border-[#E11D48] bg-[#E11D48]/20 px-3 py-1 text-xs font-semibold text-[#F8FAFC] transition-colors hover:bg-[#E11D48]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]/70"
            >
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Hecho
            </button>
          </div>
        </div>
      </motion.div>
    );
  }
);

export const ReminderAlertBanner: React.FC = () => {
  // Atomic Zustand selectors so timer ticks (`remainingMs`) never trigger re-renders
  const reminders = useGetsugaStore((s) => s.reminders);
  const justCompletedPhase = useGetsugaStore((s) => s.focus.justCompletedPhase);
  const focusMinutes = useGetsugaStore((s) => s.focus.focusMinutes);
  const breakMinutes = useGetsugaStore((s) => s.focus.breakMinutes);

  const completeReminder = useGetsugaStore((s) => s.completeReminder);
  const snoozeReminder = useGetsugaStore((s) => s.snoozeReminder);
  const startFocus = useGetsugaStore((s) => s.startFocus);
  const skipFocusPhase = useGetsugaStore((s) => s.skipFocusPhase);
  const dismissFocusCompletion = useGetsugaStore((s) => s.dismissFocusCompletion);

  const prefersReducedMotion = Boolean(useReducedMotion());

  const ringingReminders = useMemo(
    () => reminders.filter((r) => r.ringing && !r.completed),
    [reminders]
  );

  const handleCompleteReminder = useCallback(
    (id: string) => {
      audioEngine.playSlash();
      completeReminder(id);
    },
    [completeReminder]
  );

  const handleSnoozeReminder = useCallback(
    (id: string) => {
      audioEngine.playClick();
      snoozeReminder(id, 10);
    },
    [snoozeReminder]
  );

  const handleStartBreak = useCallback(() => {
    audioEngine.playClick();
    skipFocusPhase();
  }, [skipFocusPhase]);

  const handleStartNewBlock = useCallback(() => {
    audioEngine.playBankaiStart();
    startFocus(focusMinutes, breakMinutes);
  }, [breakMinutes, focusMinutes, startFocus]);

  const handleDismissCompletion = useCallback(() => {
    audioEngine.playClick();
    dismissFocusCompletion();
  }, [dismissFocusCompletion]);

  if (ringingReminders.length === 0 && justCompletedPhase === null) {
    return null;
  }

  return (
    <div
      aria-label="Alertas activas de Getsuga Desk"
      className="flex w-full flex-col gap-2"
    >
      {/* Ringing Reminders */}
      {ringingReminders.map((reminder) => (
        <RingingReminderCard
          key={reminder.id}
          reminder={reminder}
          prefersReducedMotion={prefersReducedMotion}
          onComplete={handleCompleteReminder}
          onSnooze={handleSnoozeReminder}
        />
      ))}

      {/* Focus / Break Phase Completion Banner */}
      {justCompletedPhase !== null && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.99 }}
          animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.99 }}
          transition={
            prefersReducedMotion
              ? { duration: 0.12 }
              : { type: 'spring', stiffness: 420, damping: 32 }
          }
          className={`rounded-xl border bg-[#09090B]/[0.88] p-3 text-[#F8FAFC] backdrop-blur-md ${
            justCompletedPhase === 'focus' ? 'border-[#E11D48]' : 'border-[#00D2FF]'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                  justCompletedPhase === 'focus'
                    ? 'border-[#E11D48]/60 bg-[#E11D48]/15 text-[#E11D48]'
                    : 'border-[#00D2FF]/60 bg-[#00D2FF]/15 text-[#00D2FF]'
                }`}
              >
                {justCompletedPhase === 'focus' ? (
                  <Flame className="h-4 w-4" />
                ) : (
                  <Coffee className="h-4 w-4" />
                )}
              </span>

              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#F8FAFC]">
                  {justCompletedPhase === 'focus'
                    ? 'Bloque Bankai completado'
                    : 'Descanso finalizado'}
                </p>
                <p className="truncate text-xs text-[#94A3B8] tabular-nums">
                  {justCompletedPhase === 'focus'
                    ? `+${focusMinutes} min de enfoque · Descanso de ${breakMinutes} min listo`
                    : `Energía restaurada · Listo para ${focusMinutes} min de enfoque`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDismissCompletion}
              aria-label="Cerrar aviso de sesión completada"
              title="Cerrar"
              className="flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#94A3B8] transition-colors hover:border-white/20 hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/60"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
            {justCompletedPhase === 'focus' && (
              <button
                type="button"
                onClick={handleStartBreak}
                aria-label={`Iniciar descanso de ${breakMinutes} minutos`}
                className="inline-flex min-h-[32px] min-w-[32px] items-center gap-1.5 rounded-lg border border-[#00D2FF] bg-[#00D2FF]/15 px-3 py-1 text-xs font-semibold text-[#F8FAFC] tabular-nums transition-colors hover:bg-[#00D2FF]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
              >
                <Coffee className="h-3.5 w-3.5 shrink-0 text-[#00D2FF]" aria-hidden="true" />
                Iniciar Descanso ({breakMinutes}m)
              </button>
            )}

            <button
              type="button"
              onClick={handleStartNewBlock}
              aria-label={`Iniciar nuevo bloque de enfoque de ${focusMinutes} minutos`}
              className="inline-flex min-h-[32px] min-w-[32px] items-center gap-1.5 rounded-lg border border-[#E11D48] bg-[#E11D48]/20 px-3 py-1 text-xs font-semibold text-[#F8FAFC] tabular-nums transition-colors hover:bg-[#E11D48]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]/70"
            >
              <Flame className="h-3.5 w-3.5 shrink-0 text-[#E11D48]" aria-hidden="true" />
              Nuevo Bloque ({focusMinutes}m)
            </button>

            <button
              type="button"
              onClick={handleDismissCompletion}
              aria-label="Cerrar banner de finalización"
              className="inline-flex min-h-[32px] min-w-[32px] items-center rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-[#94A3B8] transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/60"
            >
              Cerrar
            </button>
          </div>
        </motion.div>
      )}
    </div>
  );
};
