import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Flag, Plus, Sparkles, Trash2, Undo2 } from 'lucide-react';
import type { Priority } from '../../types/getsuga';
import { useGetsugaStore } from '../../store/useGetsugaStore';
import { TaskItem } from './TaskItem';

export interface TasksTabProps {
  onPlaySound?: (sound: 'slash' | 'bankaiStart' | 'click') => void;
}

export const TasksTab: React.FC<TasksTabProps> = React.memo(({ onPlaySound }) => {
  const tasks = useGetsugaStore((s) => s.tasks);
  const deletedCount = useGetsugaStore((s) => s.deletedCompletedBuffer.length);
  const undoExpiresAtMs = useGetsugaStore((s) => s.undoExpiresAtMs);
  const commandShortcut = useGetsugaStore((s) => s.shortcuts.commandPalette);
  const isBankaiRunning = useGetsugaStore(
    (s) => s.island.auraMode === 'bankai' && s.focus.isActive && !s.focus.isPaused
  );

  const addTask = useGetsugaStore((s) => s.addTask);
  const toggleTask = useGetsugaStore((s) => s.toggleTask);
  const deleteTask = useGetsugaStore((s) => s.deleteTask);
  const clearCompletedTasks = useGetsugaStore((s) => s.clearCompletedTasks);
  const undoClearCompleted = useGetsugaStore((s) => s.undoClearCompleted);
  const expireUndoBuffer = useGetsugaStore((s) => s.expireUndoBuffer);
  const setCommandOpen = useGetsugaStore((s) => s.setCommandOpen);

  const prefersReducedMotion = useReducedMotion();

  const [newTitle, setNewTitle] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Respaldo local de expiración exacta de 5s para el banner de Deshacer
  useEffect(() => {
    if (undoExpiresAtMs === null || deletedCount === 0) return;
    const delay = Math.max(0, undoExpiresAtMs - Date.now());
    const timer = window.setTimeout(() => {
      expireUndoBuffer();
    }, delay + 40);
    return () => window.clearTimeout(timer);
  }, [deletedCount, expireUndoBuffer, undoExpiresAtMs]);

  const { completedCount, totalCount } = useMemo(() => {
    let completed = 0;
    for (let i = 0; i < tasks.length; i += 1) {
      if (tasks[i].completed) completed += 1;
    }
    return { completedCount: completed, totalCount: tasks.length };
  }, [tasks]);

  const handleAddSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = newTitle.trim();
      if (!trimmed) return;
      onPlaySound?.('click');
      addTask(trimmed, priority);
      setNewTitle('');
      setPriority('normal');
    },
    [addTask, newTitle, onPlaySound, priority]
  );

  const handleTogglePriority = useCallback(() => {
    onPlaySound?.('click');
    setPriority((prev) => (prev === 'normal' ? 'high' : 'normal'));
  }, [onPlaySound]);

  const handleClearCompleted = useCallback(() => {
    onPlaySound?.('click');
    clearCompletedTasks();
  }, [clearCompletedTasks, onPlaySound]);

  const handleUndo = useCallback(() => {
    onPlaySound?.('slash');
    undoClearCompleted();
  }, [onPlaySound, undoClearCompleted]);

  const showUndoBanner = deletedCount > 0 && undoExpiresAtMs !== null;

  return (
    <section aria-label="Lista de tareas diarias" className="flex flex-col gap-2.5">
      {/* Barra superior de creación rápida */}
      <form onSubmit={handleAddSubmit} className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleTogglePriority}
          aria-label={
            priority === 'high'
              ? 'Prioridad Alta seleccionada (clic para cambiar a Normal)'
              : 'Prioridad Normal seleccionada (clic para cambiar a Alta)'
          }
          aria-pressed={priority === 'high'}
          title={priority === 'high' ? 'Prioridad Alta' : 'Prioridad Normal'}
          className={`flex min-h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70 ${
            priority === 'high'
              ? 'border-[#E11D48]/65 bg-[#E11D48]/[0.18] text-[#F8FAFC]'
              : 'border-white/[0.08] bg-white/[0.03] text-[#94A3B8] hover:border-[#00D2FF]/45 hover:text-[#F8FAFC]'
          }`}
        >
          <Flag
            className={`h-3.5 w-3.5 ${
              priority === 'high' ? 'text-[#E11D48]' : 'text-[#00D2FF]'
            }`}
            aria-hidden="true"
          />
        </button>

        <input
          ref={inputRef}
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder={
            priority === 'high' ? 'Nueva misión prioritaria...' : 'Añadir tarea y pulsar Enter...'
          }
          aria-label="Título de nueva tarea"
          className="h-[34px] min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-white/[0.035] px-2.5 text-xs text-[#F8FAFC] placeholder-[#94A3B8] outline-none transition-colors focus:border-[#00D2FF]/60 focus-visible:ring-2 focus-visible:ring-[#00D2FF]/40"
        />

        <button
          type="submit"
          aria-label="Añadir nueva tarea"
          disabled={!newTitle.trim()}
          className="flex min-h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-lg border border-[#00D2FF]/45 bg-[#00D2FF]/15 text-[#F8FAFC] transition-colors hover:bg-[#00D2FF]/25 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      {/* Lista de Tareas o Estado Vacío Accionable */}
      {totalCount === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-white/[0.1] bg-white/[0.02] px-3.5 py-4 text-center">
          <p className="text-xs font-medium text-[#F8FAFC]">Sin tareas activas hoy</p>
          <p className="text-[11px] leading-relaxed text-[#94A3B8]">
            Pulsa <span className="font-semibold text-[#F8FAFC]">Enter</span> arriba o invoca{' '}
            <span className="font-semibold text-[#F8FAFC]">{commandShortcut}</span> para registrar tu
            primera misión.
          </p>
          <div className="mt-0.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onPlaySound?.('click');
                inputRef.current?.focus();
              }}
              aria-label="Enfocar campo para crear primera tarea"
              className="inline-flex min-h-[32px] min-w-[32px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-[#F8FAFC] transition-colors hover:border-[#00D2FF]/50 hover:bg-[#00D2FF]/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
            >
              <Plus className="h-3.5 w-3.5 text-[#00D2FF]" aria-hidden="true" />
              <span>Nueva tarea</span>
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
          aria-label="Tareas del día"
          className="getsuga-scroll flex max-h-[212px] flex-col gap-1.5 overflow-y-auto pr-0.5"
        >
          {tasks.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              onToggle={toggleTask}
              onDelete={deleteTask}
              onPlaySound={onPlaySound}
            />
          ))}
        </ul>
      )}

      {/* Banner de Deshacer durante 5 segundos */}
      <AnimatePresence>
        {showUndoBanner && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, transform: 'translateY(4px)' }}
            animate={{ opacity: 1, transform: 'translateY(0px)' }}
            exit={{ opacity: 0, transform: 'translateY(4px)' }}
            transition={
              prefersReducedMotion || isBankaiRunning
                ? { duration: 0.12 }
                : { type: 'spring', stiffness: 420, damping: 32 }
            }
            className="flex items-center justify-between gap-2 rounded-lg border border-[#00D2FF]/45 bg-[#09090B]/[0.92] px-2.5 py-1.5 text-xs text-[#F8FAFC]"
          >
            <span className="truncate text-[#94A3B8] tabular-nums">
              <strong className="font-semibold text-[#F8FAFC]">{deletedCount}</strong>{' '}
              {deletedCount === 1 ? 'tarea archivada' : 'tareas archivadas'} (5s)
            </span>

            <button
              type="button"
              onClick={handleUndo}
              aria-label="Deshacer limpieza de tareas completadas"
              className="inline-flex min-h-[32px] min-w-[32px] shrink-0 items-center gap-1.5 rounded-md border border-[#00D2FF]/55 bg-[#00D2FF]/15 px-2.5 py-1 text-xs font-semibold text-[#F8FAFC] transition-colors hover:bg-[#00D2FF]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
            >
              <Undo2 className="h-3.5 w-3.5 text-[#00D2FF]" aria-hidden="true" />
              <span>Deshacer</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pie de progreso y botón Limpiar completadas */}
      {totalCount > 0 && (
        <div className="flex items-center justify-between px-0.5 text-[11px] text-[#94A3B8] tabular-nums">
          <span>
            Completadas:{' '}
            <strong className="font-semibold text-[#F8FAFC]">
              {completedCount}/{totalCount}
            </strong>
          </span>

          {completedCount > 0 && (
            <button
              type="button"
              onClick={handleClearCompleted}
              aria-label={`Limpiar ${completedCount} tareas completadas`}
              className="inline-flex min-h-[32px] min-w-[32px] items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-[#94A3B8] transition-colors hover:border-white/20 hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>Limpiar completadas</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
});

TasksTab.displayName = 'TasksTab';
