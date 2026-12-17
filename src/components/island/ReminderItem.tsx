import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, Check, Clock, Trash2 } from 'lucide-react';
import type { Reminder } from '../../types/getsuga';

export interface ReminderItemProps {
  reminder: Reminder;
  onToggle: (id: string) => void;
  onSnooze: (id: string, minutes?: number) => void;
  onDelete: (id: string) => void;
  onPlaySound?: (sound: 'slash' | 'bankaiStart' | 'click') => void;
}

/**
 * Fila individual de recordatorio envuelta en `React.memo` estricto para
 * garantizar cero re-renders durante los ticks del temporizador Bankai.
 */
export const ReminderItem: React.FC<ReminderItemProps> = React.memo(
  ({ reminder, onToggle, onSnooze, onDelete, onPlaySound }) => {
    const [isSlashing, setIsSlashing] = useState(false);
    const slashTimerRef = useRef<number | null>(null);

    useEffect(() => {
      return () => {
        if (slashTimerRef.current !== null) {
          window.clearTimeout(slashTimerRef.current);
        }
      };
    }, []);

    const handleToggleClick = useCallback(() => {
      if (!reminder.completed) {
        onPlaySound?.('slash');
        setIsSlashing(true);
        if (slashTimerRef.current !== null) {
          window.clearTimeout(slashTimerRef.current);
        }
        slashTimerRef.current = window.setTimeout(() => {
          setIsSlashing(false);
          slashTimerRef.current = null;
        }, 280);
      } else {
        onPlaySound?.('click');
      }
      onToggle(reminder.id);
    }, [onPlaySound, onToggle, reminder.completed, reminder.id]);

    const handleSnoozeClick = useCallback(() => {
      onPlaySound?.('click');
      onSnooze(reminder.id, 10);
    }, [onPlaySound, onSnooze, reminder.id]);

    const handleDeleteClick = useCallback(() => {
      onPlaySound?.('click');
      onDelete(reminder.id);
    }, [onDelete, onPlaySound, reminder.id]);

    const isRinging = reminder.ringing && !reminder.completed;

    return (
      <li
        className={`group relative flex items-center gap-2 overflow-hidden rounded-lg border py-1 pl-2 pr-1.5 transition-opacity duration-150 ${
          isRinging
            ? 'border-[#E11D48]/65 bg-[#E11D48]/[0.08]'
            : reminder.completed
            ? 'border-white/[0.06] bg-white/[0.02] opacity-75'
            : 'border-white/[0.07] bg-white/[0.025] hover:border-white/[0.14]'
        }`}
      >
        {/* Haz GPU de Corte Getsuga al completar */}
        {isSlashing && (
          <span
            aria-hidden="true"
            className="getsuga-slash-beam pointer-events-none absolute inset-0 z-10 flex items-center"
          >
            <span className="h-[2px] w-full bg-gradient-to-r from-[#FF003C] via-[#F8FAFC] to-[#00D2FF]" />
            <span className="absolute inset-0 bg-gradient-to-r from-[#E11D48]/[0.22] via-[#00D2FF]/15 to-transparent" />
          </span>
        )}

        {/* Botón Completar (>= 32x32px) */}
        <button
          type="button"
          onClick={handleToggleClick}
          aria-label={
            reminder.completed
              ? `Reactivar recordatorio (${reminder.time}): ${reminder.title}`
              : `Marcar recordatorio como hecho (${reminder.time}): ${reminder.title}`
          }
          aria-pressed={reminder.completed}
          className="relative z-20 flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
        >
          <span
            className={`flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border transition-colors ${
              reminder.completed
                ? 'border-[#00D2FF] bg-[#00D2FF]/25 text-[#F8FAFC]'
                : isRinging
                ? 'border-[#E11D48] bg-[#E11D48]/20 text-[#F8FAFC]'
                : 'border-white/25 bg-transparent hover:border-[#00D2FF]/70 hover:bg-[#00D2FF]/10'
            }`}
          >
            {reminder.completed ? (
              <Check className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
            ) : isRinging ? (
              <BellRing className="h-2.5 w-2.5 text-[#E11D48]" aria-hidden="true" />
            ) : null}
          </span>
        </button>

        {/* Hora tabular-nums + Título */}
        <div className="relative z-20 flex min-w-0 flex-1 items-center gap-2">
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
              isRinging
                ? 'border-[#E11D48]/60 bg-[#E11D48]/[0.18] text-[#F8FAFC]'
                : reminder.completed
                ? 'border-white/[0.08] bg-white/[0.03] text-[#94A3B8]'
                : 'border-[#00D2FF]/40 bg-[#00D2FF]/10 text-[#F8FAFC]'
            }`}
          >
            <Clock
              className={`h-2.5 w-2.5 ${
                isRinging
                  ? 'text-[#E11D48]'
                  : reminder.completed
                  ? 'text-[#94A3B8]'
                  : 'text-[#00D2FF]'
              }`}
              aria-hidden="true"
            />
            <span>{reminder.time}</span>
          </span>

          <span
            className={`truncate text-xs leading-snug ${
              reminder.completed
                ? 'text-[#94A3B8] line-through decoration-white/35'
                : 'font-medium text-[#F8FAFC]'
            }`}
          >
            {reminder.title}
          </span>
        </div>

        {/* Acción Posponer +10m si está sonando (>= 32x32px) */}
        {isRinging && (
          <button
            type="button"
            onClick={handleSnoozeClick}
            aria-label={`Posponer 10 minutos recordatorio: ${reminder.title}`}
            title="Posponer 10 minutos"
            className="relative z-20 flex min-h-[32px] min-w-[36px] shrink-0 items-center justify-center rounded-md border border-white/[0.14] bg-white/[0.06] px-2 text-[11px] font-semibold text-[#F8FAFC] tabular-nums transition-colors hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
          >
            +10m
          </button>
        )}

        {/* Botón Eliminar (>= 32x32px) */}
        <button
          type="button"
          onClick={handleDeleteClick}
          aria-label={`Eliminar recordatorio (${reminder.time}): ${reminder.title}`}
          title="Eliminar recordatorio"
          className="relative z-20 flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-md text-[#94A3B8] opacity-75 transition-opacity hover:bg-white/[0.06] hover:text-[#F8FAFC] hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </li>
    );
  }
);

ReminderItem.displayName = 'ReminderItem';
