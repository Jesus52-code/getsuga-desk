import React, { useCallback, useEffect } from 'react';
import { DynamicIsland } from './components/island/DynamicIsland';
import { CommandPalette } from './components/command/CommandPalette';
import { ReminderAlertBanner } from './components/command/ReminderAlertBanner';
import { useGetsugaStore } from './store/useGetsugaStore';
import { audioEngine } from './utils/audio';
import { matchesShortcutEvent } from './utils/shortcuts';
import {
  onToggleCommandPalette,
  onTrayAction,
  onWindowBlur,
  sendNativeNotification,
  showIslandWindow,
  updateGlobalShortcuts,
} from './utils/tauriBridge';

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export const App: React.FC = () => {
  // Selectores atómicos primitivos: cero re-renders de App durante ticks del reloj Bankai
  const hasRingingReminder = useGetsugaStore((s) =>
    s.reminders.some((r) => r.ringing && !r.completed)
  );
  const hasFocusCompletion = useGetsugaStore((s) => s.focus.justCompletedPhase !== null);
  const hasActiveAlert = hasRingingReminder || hasFocusCompletion;

  const handlePlaySound = useCallback((sound: 'slash' | 'bankaiStart' | 'click') => {
    switch (sound) {
      case 'slash':
        audioEngine.playSlash();
        break;
      case 'bankaiStart':
        audioEngine.playBankaiStart();
        break;
      case 'click':
        audioEngine.playClick();
        break;
    }
  }, []);

  // Tick maestro único (250ms) desacoplado de React mediante getState()
  useEffect(() => {
    const runTick = () => {
      const { focusCompleted, newlyRingingReminders } = useGetsugaStore
        .getState()
        .syncTick(Date.now());

      if (focusCompleted !== null) {
        void showIslandWindow();
        const state = useGetsugaStore.getState();
        if (!state.island.isExpanded) state.setExpanded(true);
        if (!state.island.isPinned) state.setPinned(true);

        audioEngine.playBankaiComplete();
        const title =
          focusCompleted === 'focus'
            ? 'Modo Bankai Completado — Getsuga Desk'
            : 'Descanso Finalizado — Getsuga Desk';
        const body =
          focusCompleted === 'focus'
            ? 'Has completado tu bloque de enfoque. Inicia tu descanso o continúa con otra misión.'
            : 'El descanso terminó. Lista tu espada para el siguiente bloque de enfoque.';
        void sendNativeNotification(title, body);
      }

      if (newlyRingingReminders.length > 0) {
        void showIslandWindow();
        const state = useGetsugaStore.getState();
        if (!state.island.isExpanded) state.setExpanded(true);
        if (!state.island.isPinned) state.setPinned(true);

        audioEngine.playReminderAlert();
        for (const reminder of newlyRingingReminders) {
          void sendNativeNotification(
            `Recordatorio (${reminder.time}) — Getsuga Desk`,
            reminder.title
          );
        }
      }
    };

    runTick();
    const intervalId = window.setInterval(runTick, 250);
    return () => window.clearInterval(intervalId);
  }, []);

  // Sincronización inicial de atajos globales persistidos hacia Rust tras rehidratación
  useEffect(() => {
    const syncPersistedShortcuts = () => {
      const { commandPalette, toggleVisibility } = useGetsugaStore.getState().shortcuts;
      void updateGlobalShortcuts(commandPalette, toggleVisibility);
    };

    if (useGetsugaStore.persist.hasHydrated()) {
      syncPersistedShortcuts();
    }

    const unsubHydration = useGetsugaStore.persist.onFinishHydration(() => {
      syncPersistedShortcuts();
    });

    return () => {
      unsubHydration();
    };
  }, []);

  // Atajos globales en ventana enfocada / modo navegador (Command Palette dinámico, Escape, 1/2/3)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.target instanceof Element && e.target.closest('[data-shortcut-recorder="true"]')) ||
        document.querySelector('[data-shortcut-recorder="true"]') !== null
      ) {
        return;
      }

      const state = useGetsugaStore.getState();

      if (matchesShortcutEvent(e, state.shortcuts.commandPalette)) {
        e.preventDefault();
        state.toggleCommandPalette();
        return;
      }

      if (e.key === 'Escape') {
        if (state.island.isCommandOpen) {
          e.preventDefault();
          state.setCommandOpen(false);
          return;
        }
        if (state.island.isExpanded || state.island.isPinned) {
          e.preventDefault();
          if (state.focus.justCompletedPhase !== null) {
            state.dismissFocusCompletion();
          }
          state.collapseIsland();
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && !isEditableElement(e.target)) {
        if (state.island.isExpanded && !state.island.isCommandOpen) {
          if (e.key === '1') {
            state.setActiveTab('focus');
          } else if (e.key === '2') {
            state.setActiveTab('tasks');
          } else if (e.key === '3') {
            state.setActiveTab('reminders');
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Suscripción a eventos nativos de Tauri v2 (Global Shortcut, Blur externo y System Tray)
  useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];

    void Promise.all([
      onToggleCommandPalette(() => {
        if (disposed) return;
        useGetsugaStore.getState().toggleCommandPalette();
      }),
      onWindowBlur(() => {
        if (disposed) return;
        const state = useGetsugaStore.getState();
        const ringingNow = state.reminders.some((r) => r.ringing && !r.completed);
        if (ringingNow || state.focus.justCompletedPhase !== null) {
          return;
        }
        if (state.island.isCommandOpen) {
          state.setCommandOpen(false);
        }
        if (state.island.isExpanded || state.island.isPinned) {
          state.collapseIsland();
        }
      }),
      onTrayAction((action) => {
        if (disposed) return;
        const state = useGetsugaStore.getState();
        switch (action) {
          case 'expand':
            state.setCommandOpen(false);
            state.setExpanded(true);
            state.setPinned(true);
            break;
          case 'collapse':
            state.setCommandOpen(false);
            state.collapseIsland();
            break;
          case 'command':
            state.setExpanded(true);
            state.setPinned(true);
            state.setCommandOpen(true);
            break;
          case 'mute':
            state.toggleMute();
            break;
          case 'reset-pos':
            state.setExpanded(true);
            state.setPinned(false);
            break;
        }
      }),
    ]).then((cleanupFns) => {
      if (disposed) {
        cleanupFns.forEach((fn) => fn());
      } else {
        unlisteners.push(...cleanupFns);
      }
    });

    return () => {
      disposed = true;
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  return (
    <DynamicIsland
      commandSlot={<CommandPalette />}
      alertSlot={hasActiveAlert ? <ReminderAlertBanner /> : null}
      hasActiveAlert={hasActiveAlert}
      onPlaySound={handlePlaySound}
    />
  );
};

export default App;
