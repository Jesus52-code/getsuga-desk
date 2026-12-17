import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Bell,
  CheckSquare,
  CornerDownLeft,
  Flame,
  Mic,
  MicOff,
  Sparkles,
  X,
} from 'lucide-react';
import type { ParsedCommand } from '../../types/getsuga';
import { useGetsugaStore } from '../../store/useGetsugaStore';
import { parseCommandInput } from '../../utils/parser';
import { audioEngine } from '../../utils/audio';
import {
  createVoiceProvider,
  type VoiceProvider,
  type VoiceStatus,
} from '../../utils/voice';

interface ExampleChip {
  readonly text: string;
  readonly ariaLabel: string;
  readonly accent: 'bankai' | 'shikai';
}

const EXAMPLE_CHIPS: readonly ExampleChip[] = [
  {
    text: 'Enfoque 45 min',
    ariaLabel: 'Usar ejemplo: Enfoque 45 min',
    accent: 'bankai',
  },
  {
    text: 'Recordar entrenar a las 18:00',
    ariaLabel: 'Usar ejemplo: Recordar entrenar a las 18:00',
    accent: 'shikai',
  },
  {
    text: 'Tarea urgente revisar facturas',
    ariaLabel: 'Usar ejemplo: Tarea urgente revisar facturas',
    accent: 'bankai',
  },
];

export const CommandPalette: React.FC = () => {
  const isCommandOpen = useGetsugaStore((s) => s.island.isCommandOpen);
  const setCommandOpen = useGetsugaStore((s) => s.setCommandOpen);
  const setActiveTab = useGetsugaStore((s) => s.setActiveTab);
  const setExpanded = useGetsugaStore((s) => s.setExpanded);
  const startFocus = useGetsugaStore((s) => s.startFocus);
  const addReminder = useGetsugaStore((s) => s.addReminder);
  const addTask = useGetsugaStore((s) => s.addTask);

  const prefersReducedMotion = useReducedMotion();

  const [query, setQuery] = useState<string>('');
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle');
  const [voiceMessage, setVoiceMessage] = useState<string | undefined>(undefined);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const voiceProviderRef = useRef<VoiceProvider | null>(null);

  const getProvider = useCallback((): VoiceProvider => {
    if (!voiceProviderRef.current) {
      voiceProviderRef.current = createVoiceProvider();
    }
    return voiceProviderRef.current;
  }, []);

  const stopDictation = useCallback(() => {
    if (voiceProviderRef.current) {
      voiceProviderRef.current.stop();
    }
    setVoiceStatus((prev) => (prev === 'listening' ? 'idle' : prev));
  }, []);

  // Auto-focus input when opened; clean up dictation when closed or unmounted
  useEffect(() => {
    if (!isCommandOpen) {
      stopDictation();
      return;
    }

    const focusFrame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });

    return () => {
      window.cancelAnimationFrame(focusFrame);
    };
  }, [isCommandOpen, stopDictation]);

  useEffect(() => {
    return () => {
      voiceProviderRef.current?.stop();
    };
  }, []);

  const parsed: ParsedCommand | null = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return null;
    return parseCommandInput(trimmed);
  }, [query]);

  const closePalette = useCallback(() => {
    stopDictation();
    setQuery('');
    setVoiceMessage(undefined);
    setCommandOpen(false);
  }, [setCommandOpen, stopDictation]);

  const executeCommand = useCallback(
    (cmd: ParsedCommand | null) => {
      if (!cmd) return;

      stopDictation();

      if (cmd.kind === 'focus') {
        audioEngine.playBankaiStart();
        startFocus(cmd.focusMinutes, cmd.breakMinutes);
        setCommandOpen(false);
      } else if (cmd.kind === 'reminder') {
        audioEngine.playSlash();
        addReminder(cmd.title, cmd.time);
        setActiveTab('reminders');
        setExpanded(true);
        setCommandOpen(false);
      } else {
        audioEngine.playSlash();
        addTask(cmd.title, cmd.priority);
        setActiveTab('tasks');
        setExpanded(true);
        setCommandOpen(false);
      }

      setQuery('');
      setVoiceMessage(undefined);
    },
    [
      addReminder,
      addTask,
      setActiveTab,
      setCommandOpen,
      setExpanded,
      startFocus,
      stopDictation,
    ]
  );

  const handleToggleVoice = useCallback(() => {
    const provider = getProvider();

    if (voiceStatus === 'listening') {
      audioEngine.playClick();
      provider.stop();
      setVoiceStatus('idle');
      setVoiceMessage(undefined);
      inputRef.current?.focus();
      return;
    }

    audioEngine.playClick();
    provider.start(
      (transcript) => {
        setQuery(transcript);
        inputRef.current?.focus();
      },
      (status, message) => {
        setVoiceStatus(status);
        setVoiceMessage(message);
      }
    );
  }, [getProvider, voiceStatus]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        audioEngine.playClick();
        closePalette();
        return;
      }

      if (event.key === 'Enter') {
        event.preventDefault();
        if (parsed) {
          executeCommand(parsed);
        }
      }
    },
    [closePalette, executeCommand, parsed]
  );

  const handleSelectChip = useCallback((chipText: string) => {
    audioEngine.playClick();
    setQuery(chipText);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, []);

  if (!isCommandOpen) {
    return null;
  }

  const isListening = voiceStatus === 'listening';
  const hasVoiceWarning =
    voiceStatus === 'unsupported' || voiceStatus === 'denied' || voiceStatus === 'error';

  return (
    <motion.section
      aria-label="Paleta de comandos rápidos Getsuga"
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.99 }}
      animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.99 }}
      transition={
        prefersReducedMotion
          ? { duration: 0.12 }
          : { type: 'spring', stiffness: 420, damping: 32 }
      }
      className="w-full rounded-xl border border-white/[0.08] bg-[#09090B]/[0.88] p-3 text-[#F8FAFC] backdrop-blur-md"
    >
      {/* Top Row: Command Input + Voice Mic + Submit + Close */}
      <div className="flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#00D2FF]"
        >
          <Sparkles className="h-4 w-4" />
        </span>

        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          autoFocus
          spellCheck={false}
          autoComplete="off"
          placeholder="Enfoque 45 min, Recordar a las 18:00, Tarea urgente..."
          aria-label="Escribir comando rápido en lenguaje natural"
          className="h-9 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 text-sm text-[#F8FAFC] placeholder-[#94A3B8] outline-none transition-colors focus:border-[#00D2FF]/60 focus-visible:ring-2 focus-visible:ring-[#00D2FF]/40"
        />

        {/* Microphone Dictation Button (>=32x32px) */}
        <button
          type="button"
          onClick={handleToggleVoice}
          aria-label="Dictar comando por voz"
          aria-pressed={isListening}
          title={isListening ? 'Detener dictado' : 'Dictar comando por voz (es-ES)'}
          className={`relative flex min-h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/60 ${
            isListening
              ? 'border-[#E11D48] bg-[#E11D48]/20 text-[#F8FAFC]'
              : 'border-white/[0.08] bg-white/[0.04] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]'
          }`}
        >
          {isListening && !prefersReducedMotion && (
            <motion.span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-lg border border-[#E11D48]"
              initial={{ opacity: 0.75, scale: 1 }}
              animate={{ opacity: [0.75, 0.15, 0.75], scale: [1, 1.12, 1] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
            />
          )}
          {hasVoiceWarning ? (
            <MicOff className="h-4 w-4 text-[#94A3B8]" />
          ) : (
            <Mic className="h-4 w-4" />
          )}
        </button>

        {/* Confirm / Enter Button (>=32x32px) */}
        {parsed && (
          <button
            type="button"
            onClick={() => executeCommand(parsed)}
            aria-label="Ejecutar comando detectado"
            title="Ejecutar comando (Enter)"
            className="flex min-h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-lg border border-[#00D2FF]/50 bg-[#00D2FF]/15 text-[#F8FAFC] transition-colors hover:bg-[#00D2FF]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/60"
          >
            <CornerDownLeft className="h-4 w-4" />
          </button>
        )}

        {/* Close Button (>=32x32px) */}
        <button
          type="button"
          onClick={() => {
            audioEngine.playClick();
            closePalette();
          }}
          aria-label="Cerrar paleta de comandos"
          title="Cerrar (Esc)"
          className="flex min-h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#94A3B8] transition-colors hover:border-white/20 hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/60"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Voice Dictation Status / Graceful Fallback Hint */}
      {(isListening || voiceMessage) && (
        <div
          role="status"
          aria-live="polite"
          className="mt-2 flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5 text-xs text-[#94A3B8]"
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${
              isListening ? 'bg-[#E11D48]' : 'bg-[#94A3B8]'
            }`}
          />
          <span className="truncate">
            {voiceMessage ?? (isListening ? 'Escuchando en español...' : '')}
          </span>
        </div>
      )}

      {/* Live NLP Intent Preview Badge */}
      {parsed ? (
        <div
          aria-live="polite"
          className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-2"
        >
          <div className="flex min-w-0 items-center gap-2">
            {parsed.kind === 'focus' && (
              <>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#E11D48] bg-[#E11D48]/15 px-2 py-0.5 text-xs font-semibold text-[#F8FAFC] tabular-nums">
                  <Flame className="h-3.5 w-3.5 text-[#E11D48]" aria-hidden="true" />
                  Modo Bankai · {parsed.focusMinutes}/{parsed.breakMinutes}m
                </span>
                <span className="truncate text-xs text-[#94A3B8] tabular-nums">
                  Iniciar sesión de {parsed.focusMinutes} min
                </span>
              </>
            )}

            {parsed.kind === 'reminder' && (
              <>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#00D2FF] bg-[#00D2FF]/15 px-2 py-0.5 text-xs font-semibold text-[#F8FAFC] tabular-nums">
                  <Bell className="h-3.5 w-3.5 text-[#00D2FF]" aria-hidden="true" />
                  Recordatorio · {parsed.time}
                </span>
                <span className="truncate text-xs text-[#F8FAFC]">{parsed.title}</span>
              </>
            )}

            {parsed.kind === 'task' && (
              <>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold text-[#F8FAFC] ${
                    parsed.priority === 'high'
                      ? 'border-[#E11D48] bg-[#E11D48]/15'
                      : 'border-[#00D2FF] bg-[#00D2FF]/15'
                  }`}
                >
                  <CheckSquare
                    className={`h-3.5 w-3.5 ${
                      parsed.priority === 'high' ? 'text-[#E11D48]' : 'text-[#00D2FF]'
                    }`}
                    aria-hidden="true"
                  />
                  {parsed.priority === 'high' ? 'Tarea Alta' : 'Tarea Normal'}
                </span>
                <span className="truncate text-xs text-[#F8FAFC]">{parsed.title}</span>
              </>
            )}
          </div>

          <span className="shrink-0 rounded border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 text-[11px] font-medium text-[#94A3B8]">
            Enter
          </span>
        </div>
      ) : (
        /* Quick Clickable Example Chips when Input is Empty */
        <div className="mt-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
            <span>Sugerencias rápidas (1 clic):</span>
            <span className="tabular-nums">Esc para cerrar</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLE_CHIPS.map((chip) => (
              <button
                key={chip.text}
                type="button"
                onClick={() => handleSelectChip(chip.text)}
                aria-label={chip.ariaLabel}
                className={`inline-flex min-h-[32px] min-w-[32px] items-center rounded-lg border px-2.5 py-1 text-xs text-[#F8FAFC] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D2FF]/60 ${
                  chip.accent === 'bankai'
                    ? 'border-[#E11D48]/40 bg-[#E11D48]/[0.08] hover:border-[#E11D48]/75 hover:bg-[#E11D48]/[0.15]'
                    : 'border-[#00D2FF]/40 bg-[#00D2FF]/[0.08] hover:border-[#00D2FF]/75 hover:bg-[#00D2FF]/[0.15]'
                }`}
              >
                {chip.text}
              </button>
            ))}
          </div>
        </div>
      )}
    </motion.section>
  );
};
