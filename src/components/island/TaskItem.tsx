import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import type { Task } from '../../types/getsuga';

export interface TaskItemProps {
  task: Task;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onPlaySound?: (sound: 'slash' | 'bankaiStart' | 'click') => void;
}

/**
 * Fila individual de tarea con `React.memo` estricto y animación GPU
 * de Corte Getsuga (280ms, `scaleX` + `opacity`) al completar.
 */
export const TaskItem: React.FC<TaskItemProps> = React.memo(
  ({ task, onToggle, onDelete, onPlaySound }) => {
    const [isSlashing, setIsSlashing] = useState(false);
    const slashTimeoutRef = useRef<number | null>(null);

    useEffect(() => {
      return () => {
        if (slashTimeoutRef.current !== null) {
          window.clearTimeout(slashTimeoutRef.current);
        }
      };
    }, []);

    const handleCompleteClick = useCallback(() => {
      if (!task.completed) {
        onPlaySound?.('slash');
        setIsSlashing(true);
        if (slashTimeoutRef.current !== null) {
          window.clearTimeout(slashTimeoutRef.current);
        }
        slashTimeoutRef.current = window.setTimeout(() => {
          setIsSlashing(false);
          slashTimeoutRef.current = null;
        }, 280);
      } else {
        onPlaySound?.('click');
      }
      onToggle(task.id);
    }, [onPlaySound, onToggle, task.completed, task.id]);

    const handleDeleteClick = useCallback(() => {
      onPlaySound?.('click');
      onDelete(task.id);
    }, [onDelete, onPlaySound, task.id]);

    const isHigh = task.priority === 'high';

    return (
      <li
        className={`group relative flex items-center gap-2 overflow-hidden rounded-lg border border-white/[0.07] bg-white/[0.025] py-1 pl-2.5 pr-1.5 transition-opacity duration-150 ${
          task.completed ? 'opacity-75' : 'opacity-100 hover:border-white/[0.14]'
        }`}
      >
        {/* Indicador lateral de prioridad (Carmesí #E11D48 Alta / Shikai #00D2FF Normal) */}
        <span
          aria-hidden="true"
          className={`absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r-full ${
            isHigh ? 'bg-[#E11D48]' : 'bg-[#00D2FF]'
          }`}
        />

        {/* Haz GPU de Corte Getsuga (280ms, scaleX + opacity únicamente) */}
        {isSlashing && (
          <span
            aria-hidden="true"
            className="getsuga-slash-beam pointer-events-none absolute inset-0 z-10 flex items-center"
          >
            <span className="h-[2px] w-full bg-gradient-to-r from-[#FF003C] via-[#F8FAFC] to-[#00D2FF]" />
            <span className="absolute inset-0 bg-gradient-to-r from-[#E11D48]/25 via-[#00D2FF]/[0.18] to-transparent" />
          </span>
        )}

        {/* Botón Completar (>= 32x32px Fitts's Law) */}
        <button
          type="button"
          onClick={handleCompleteClick}
          aria-label={
            task.completed
              ? `Marcar tarea como pendiente: ${task.title}`
              : `Completar tarea: ${task.title}`
          }
          aria-pressed={task.completed}
          className="relative z-20 flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
        >
          <span
            className={`flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border transition-colors ${
              task.completed
                ? isHigh
                  ? 'border-[#E11D48] bg-[#E11D48]/25 text-[#F8FAFC]'
                  : 'border-[#00D2FF] bg-[#00D2FF]/25 text-[#F8FAFC]'
                : isHigh
                ? 'border-[#E11D48]/65 bg-transparent hover:bg-[#E11D48]/[0.12]'
                : 'border-white/25 bg-transparent hover:border-[#00D2FF]/70 hover:bg-[#00D2FF]/10'
            }`}
          >
            {task.completed && <Check className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />}
          </span>
        </button>

        {/* Título de la tarea (WCAG AA: #F8FAFC activa / #94A3B8 completada, jamás neón) */}
        <div className="relative z-20 flex min-w-0 flex-1 items-center gap-1.5">
          <span
            className={`truncate text-xs leading-snug ${
              task.completed
                ? 'text-[#94A3B8] line-through decoration-white/35'
                : 'font-medium text-[#F8FAFC]'
            }`}
          >
            {task.title}
          </span>

          {isHigh && !task.completed && (
            <span className="shrink-0 rounded border border-[#E11D48]/45 bg-[#E11D48]/[0.12] px-1.5 py-0.5 text-[10px] font-semibold text-[#F8FAFC]">
              Alta
            </span>
          )}
        </div>

        {/* Botón Eliminar (>= 32x32px Fitts's Law) */}
        <button
          type="button"
          onClick={handleDeleteClick}
          aria-label={`Eliminar tarea: ${task.title}`}
          title="Eliminar tarea"
          className="relative z-20 flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-md text-[#94A3B8] opacity-75 transition-opacity hover:bg-white/[0.06] hover:text-[#F8FAFC] hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/70"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </li>
    );
  }
);

TaskItem.displayName = 'TaskItem';
