import React from 'react';

export interface GetsugaIconProps {
  className?: string;
}

/**
 * Emblema Shinigami Sustituto / Guardia Shikai (#00D2FF)
 * Geometría limpia inspirada en la insignia de Shinigami Sustituto y Zangetsu.
 */
export const ShinigamiEmblem: React.FC<GetsugaIconProps> = React.memo(
  ({ className = 'h-4 w-4' }) => (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Escudo pentagonal estilizado de Shinigami Sustituto */}
      <path
        d="M12 2.25L20.25 7.5L17.4 19.75H6.6L3.75 7.5L12 2.25Z"
        stroke="#00D2FF"
        strokeWidth="1.65"
        strokeLinejoin="round"
        fill="rgba(0, 210, 255, 0.1)"
      />
      {/* Núcleo espiritual / hoja vertical sutil */}
      <path
        d="M12 6.25V16.75M8.5 10.5L12 8.25L15.5 10.5"
        stroke="#F8FAFC"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="14.25" r="1.25" fill="#00D2FF" />
    </svg>
  )
);
ShinigamiEmblem.displayName = 'ShinigamiEmblem';

/**
 * Emblema Bankai / Luna Carmesí & Máscara Hollow (#E11D48 / #FF003C)
 * Representa Tensa Zangetsu y el arco lunar carmesí de Getsuga Tenshou.
 */
export const HollowBankaiEmblem: React.FC<GetsugaIconProps> = React.memo(
  ({ className = 'h-4 w-4' }) => (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Creciente lunar carmesí Getsuga */}
      <path
        d="M18.6 15.2A7.75 7.75 0 0 1 8.8 5.4a7.8 7.8 0 1 0 9.8 9.8Z"
        stroke="#E11D48"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="rgba(225, 29, 72, 0.18)"
      />
      {/* Trazos diagonales de máscara Hollow / corte espiritual */}
      <path
        d="M6.5 17.5L18.25 5.75"
        stroke="#FF003C"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
      <path
        d="M10.25 18.25L18.75 9.75"
        stroke="#F8FAFC"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
    </svg>
  )
);
HollowBankaiEmblem.displayName = 'HollowBankaiEmblem';

/**
 * Ícono compacto de Llama Espiritual (Racha Diaria / Streak)
 */
export const ReiatsuStreakIcon: React.FC<GetsugaIconProps> = React.memo(
  ({ className = 'h-3.5 w-3.5' }) => (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M10.6 2.2C10.9 5.1 13.9 6.6 14.6 9.8C15.2 12.6 13.3 16.5 10 17.5C6.7 16.5 4.8 12.8 5.7 9.6C6.2 7.9 7.4 6.9 7.8 5.5C8.5 7.2 9.7 7.6 9.9 9.1C10.9 7.4 10.9 4.7 10.6 2.2Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="currentColor"
        fillOpacity="0.16"
      />
    </svg>
  )
);
ReiatsuStreakIcon.displayName = 'ReiatsuStreakIcon';
