import React, { useCallback, useMemo, useRef, useState } from 'react';
import { BellPlus, Clock, Plus, Sparkles } from 'lucide-react';
import { useGetsugaStore } from '../../store/useGetsugaStore';
import { ReminderItem } from './ReminderItem';

export interface RemindersTabProps {
  onPlaySound?: (sound: 'slash' | 'bankaiStart' | 'click') => void;
}

function getOffsetTimeHHMM(offsetMinutes: number): string {
  const target = new Date(Date.now() + offsetMinutes * 60_000);
  const h = String(target.getHours()).padStart(2, '0');
  const m = String(target.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export const RemindersTab: React.FC<RemindersTabProps> = React.memo(({ onPlaySound }) => {
  const reminders = useGetsugaStore((s) => s.reminders);
  const commandShortcut = useGetsugaStore((s) => s.shortcuts.commandPalette);
  const addReminder = useGetsugaStore((s) => s.addReminder);
  const toggleReminder = useGetsugaStore((s) => s.toggleReminder);
  const snoozeReminder = useGetsugaStore((s) => s.snoozeReminder);
  const deleteReminder = useGetsugaStore((s) => s.deleteReminder);
  const setCommandOpen = useGetsugaStore((s) => s.setCommandOpen);

  const [time, setTime] = useState<string>(() => getOffsetTimeHHMM(30));
  const [title, setTitle] = useState<string>('');
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const { pendingCount, completedCount } = useMemo(() => {
    let pending = 0;
    let completed = 0;
    for (let i = 0; i < reminders.length; i += 1) {
      if (reminders[i].completed) {
        completed += 1;
      } else {
        pending += 1;
      }
    }
    return { pendingCount: pending, completedCount: completed };
  }, [reminders]);

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmedTitle = title.trim();
      if (!trimmedTitle || !time) return;
      onPlaySound?.('click');
      addReminder(trimmedTitle, time);
      setTitle('');
      setTime(getOffsetTimeHHMM(30));
    },
    [addReminder, onPlaySound, time, title]
  );

  const handleQuickPlus15 = useCallback(() => {
    onPlaySound?.('click');
    setTime(getOffsetTimeHHMM(15));
    window.requestAnimationFrame(() => {
      titleInputRef.current?.focus();
    });
  }, [onPlaySound]);

  return (
    <section aria-label="Recordatorios programados" className="flex flex-col gap-2.5">
      {/* Formulario compacto HH:mm + Título */}
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          required
          aria-label="Hora del recordatorio (HH:mm)"
          className="h-[34px] w-[96px] shrink-0 rounded-lg border border-white/[0.08] bg-white/[0.035] px-2 font-mono text-xs font-semibold text-[#F8FAFC] tabular-nums outline-none transition-colors focus:border-[#00D2FF]/60 focus-visible:ring-2 focus-visible:ring-[#00D2FF]/40"
        />

        <input
          ref={titleInputRef}
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ej. Reunión de diseño..."
          aria-label="Descripción del recordatorio"
          className="h-[34px] min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-white/[0.035] px-2.5 text-xs text-[#F8FAFC] placeholder-[#94A3B8] outline-none transition-colors focus:border-[#00D2FF]/60 focus-visible:ring-2 focus-visible:ring-[#00D2FF]/40"
        />

        <button
          type="submit"
          aria-label="Programar nuevo recordatorio"
          disabled={!title.trim() || !time}
          className="flex min-h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-lg border border-[#00D2FF]/45 bg-[#00D2FF]/15 text-[#F8FAFC] transition-colors hover:bg-[#00D2FF]/25 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      {/* Lista de Recordatorios o Estado Vacío Útil */}
      {reminders.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-white/[0.1] bg-white/[0.02] px-3.5 py-4 text-center">
          <p className="text-xs font-medium text-[#F8FAFC]">Sin recordatorios activos</p>
          <p className="text-[11px] leading-relaxed text-[#94A3B8]">
            Programa una hora exacta arriba o dicta{' '}
            <span className="font-semibold text-[#F8FAFC]">&ldquo;Recordar a las 15:00&rdquo;</span>{' '}
            en Command Palette.
          </p>
          <div className="mt-0.5 flex items-center gap-2">
            <button
              type="button"
              onClick={handleQuickPlus15}
              aria-label="Preconfigurar recordatorio en 15 minutos"
              className="inline-flex min-h-[32px] min-w-[32px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-[#F8FAFC] tabular-nums transition-colors hover:border-[#00D2FF]/50 hover:bg-[#00D2FF]/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
            >
              <Clock className="h-3.5 w-3.5 text-[#00D2FF]" aria-hidden="true" />
              <span>Aviso +15 min</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onPlaySound?.('click');
                setCommandOpen(true);
              }}
              aria-label="Abrir paleta de comandos rápidos"
              className="inline-flex min-h-[32px] min-w-[32px] items-center gap-1.5 rounded-lg border border-[#00D2FF]/40 bg-[#00D2FF]/10 px-2.5 py-1 text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-[#00D2FF]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#00D2FF]" aria-hidden="true" />
              <span>{commandShortcut}</span>
            </button>
          </div>
        </div>
      ) : (
        <ul
          aria-label="Lista de recordatorios"
          className="getsuga-scroll flex max-h-[212px] flex-col gap-1.5 overflow-y-auto pr-0.5"
        >
          {reminders.map((reminder) => (
            <ReminderItem
              key={reminder.id}
              reminder={reminder}
              onToggle={toggleReminder}
              onSnooze={snoozeReminder}
              onDelete={deleteReminder}
              onPlaySound={onPlaySound}
            />
          ))}
        </ul>
      )}

      {/* Resumen compacto inferior */}
      {reminders.length > 0 && (
        <div className="flex items-center justify-between px-0.5 text-[11px] text-[#94A3B8] tabular-nums">
          <span className="inline-flex items-center gap-1">
            <BellPlus className="h-3 w-3 text-[#00D2FF]" aria-hidden="true" />
            <span>
              Pendientes: <strong className="font-semibold text-[#F8FAFC]">{pendingCount}</strong>
            </span>
          </span>
          <span>
            Hechos: <strong className="font-semibold text-[#F8FAFC]">{completedCount}</strong>
          </span>
        </div>
      )}
    </section>
  );
});

RemindersTab.displayName = 'RemindersTab';
