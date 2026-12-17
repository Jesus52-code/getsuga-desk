import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { computeReiatsuPercent, useGetsugaStore } from '../../store/useGetsugaStore';

export interface ReiatsuBarProps {
  className?: string;
}

/**
 * Barra inferior de 2px de Energía Espiritual (Reiatsu).
 * Suscribe directamente al porcentaje entero (0..100) para evitar re-renders
 * innecesarios en cada tick del reloj y anima exclusivamente `scaleX` + `opacity` en GPU.
 */
export const ReiatsuBar: React.FC<ReiatsuBarProps> = React.memo(({ className = '' }) => {
  const auraMode = useGetsugaStore((s) => s.island.auraMode);
  const isBankaiRunning = useGetsugaStore(
    (s) => s.island.auraMode === 'bankai' && s.focus.isActive && !s.focus.isPaused
  );
  const percent = useGetsugaStore((s) =>
    computeReiatsuPercent(
      s.tasks,
      s.stats.completedTasksArchivedToday,
      s.focus,
      s.island.auraMode
    )
  );

  const prefersReducedMotion = useReducedMotion();
  const normalizedScale = Math.min(1, Math.max(0, percent / 100));
  const isBankai = auraMode === 'bankai';

  return (
    <div
      role="progressbar"
      aria-label={
        isBankai ? 'Progreso de sesión Modo Bankai' : 'Nivel de Reiatsu diario (tareas completadas)'
      }
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={`pointer-events-none relative h-[2px] w-full overflow-hidden bg-white/[0.07] ${className}`}
    >
      <motion.div
        initial={false}
        animate={{
          scaleX: normalizedScale,
          opacity: percent > 0 ? 1 : 0,
        }}
        transition={
          prefersReducedMotion || isBankaiRunning
            ? { duration: 0.12, ease: 'easeOut' }
            : { type: 'spring', stiffness: 420, damping: 32 }
        }
        style={{ transformOrigin: 'left center' }}
        className={`h-full w-full will-change-transform ${
          isBankai
            ? 'bg-gradient-to-r from-[#E11D48] via-[#E11D48] to-[#FF003C]'
            : 'bg-gradient-to-r from-[#00A8CC] via-[#00D2FF] to-[#33DBFF]'
        }`}
      />
    </div>
  );
});

ReiatsuBar.displayName = 'ReiatsuBar';
