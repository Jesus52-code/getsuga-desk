import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type {
  AuraMode,
  DailyStats,
  FocusPhase,
  FocusSession,
  GetsugaBackupData,
  IslandState,
  IslandTab,
  Priority,
  Reminder,
  ShortcutSettings,
  Task,
} from '../types/getsuga';
import { normalizeShortcutString } from '../utils/shortcuts';

const STORAGE_KEY = 'getsuga-desk-v1';
const UNDO_WINDOW_MS = 5_000;
const DEFAULT_FOCUS_MINUTES = 25;
const DEFAULT_BREAK_MINUTES = 5;

export const DEFAULT_SHORTCUTS: ShortcutSettings = {
  commandPalette: 'Ctrl+Space',
  toggleVisibility: 'Ctrl+Shift+Space',
};

export interface SyncTickResult {
  focusCompleted: FocusPhase | null;
  newlyRingingReminders: Reminder[];
}

const IDLE_TICK_RESULT: SyncTickResult = {
  focusCompleted: null,
  newlyRingingReminders: [],
};

export interface GetsugaStore {
  tasks: Task[];
  deletedCompletedBuffer: Task[];
  undoExpiresAtMs: number | null;
  reminders: Reminder[];
  focus: FocusSession;
  stats: DailyStats;
  island: IslandState;
  shortcuts: ShortcutSettings;

  setExpanded: (expanded: boolean) => void;
  setPinned: (pinned: boolean) => void;
  collapseIsland: () => void;
  setCommandOpen: (open: boolean) => void;
  toggleCommandPalette: () => void;
  setActiveTab: (tab: IslandTab) => void;
  toggleMute: () => void;
  setShortcuts: (shortcuts: ShortcutSettings) => void;
  resetShortcuts: () => void;

  startFocus: (focusMinutes: number, breakMinutes?: number) => void;
  pauseFocus: () => void;
  resumeFocus: () => void;
  resetFocus: () => void;
  stopFocus: () => void;
  skipFocusPhase: () => void;
  dismissFocusCompletion: () => void;
  setCustomFocusPreset: (focusMinutes: number, breakMinutes: number) => void;

  addTask: (title: string, priority?: Priority) => void;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;
  clearCompletedTasks: () => void;
  undoClearCompleted: () => void;
  expireUndoBuffer: () => void;

  addReminder: (title: string, time: string) => void;
  completeReminder: (id: string) => void;
  snoozeReminder: (id: string, minutes?: number) => void;
  deleteReminder: (id: string) => void;
  toggleReminder: (id: string) => void;

  syncTick: (nowMs?: number) => SyncTickResult;
  exportBackupData: () => GetsugaBackupData;
  importBackupData: (data: GetsugaBackupData) => boolean;
}

interface PersistedGetsugaSlice {
  tasks: Task[];
  reminders: Reminder[];
  focus: FocusSession;
  stats: DailyStats;
  island: Pick<IslandState, 'activeTab' | 'isMuted' | 'auraMode'>;
  shortcuts: ShortcutSettings;
}

export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getYesterdayDateString(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() - 1);
    return getLocalDateString(fallback);
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  d.setDate(d.getDate() - 1);
  return getLocalDateString(d);
}

function formatTimeHHMM(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function normalizeTimeHHMM(raw: string): string | null {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }
    if (!a.completed) {
      if (a.priority !== b.priority) {
        return a.priority === 'high' ? -1 : 1;
      }
      return b.createdAt - a.createdAt;
    }
    return (b.completedAt ?? b.createdAt) - (a.completedAt ?? a.createdAt);
  });
}

function sortReminders(reminders: Reminder[]): Reminder[] {
  return [...reminders].sort((a, b) => {
    const aRinging = a.ringing && !a.completed;
    const bRinging = b.ringing && !b.completed;
    if (aRinging !== bRinging) {
      return aRinging ? -1 : 1;
    }
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }
    const timeDiff = a.time.localeCompare(b.time);
    if (timeDiff !== 0) return timeDiff;
    return a.createdAt - b.createdAt;
  });
}

function creditDailyActivity(stats: DailyStats, targetDateStr: string): DailyStats {
  if (stats.lastActiveDate === targetDateStr) {
    return stats;
  }
  const yesterdayStr = getYesterdayDateString(targetDateStr);
  const nextStreak = stats.lastActiveDate === yesterdayStr ? stats.streak + 1 : 1;
  return {
    ...stats,
    streak: nextStreak,
    lastActiveDate: targetDateStr,
  };
}

function applyDailyRollover(
  tasks: Task[],
  reminders: Reminder[],
  stats: DailyStats,
  todayStr: string
): { tasks: Task[]; reminders: Reminder[]; stats: DailyStats } {
  if (stats.date === todayStr) {
    return { tasks, reminders, stats };
  }

  const hadActivityOnStoredDate =
    stats.lastActiveDate === stats.date ||
    stats.focusedMinutesToday > 0 ||
    stats.completedTasksArchivedToday > 0 ||
    tasks.some((t) => t.completed);

  let reconciledStats = stats;
  if (hadActivityOnStoredDate && reconciledStats.lastActiveDate !== stats.date) {
    reconciledStats = creditDailyActivity(reconciledStats, stats.date);
  }

  const yesterdayOfToday = getYesterdayDateString(todayStr);
  const isStreakAlive =
    reconciledStats.lastActiveDate === todayStr ||
    reconciledStats.lastActiveDate === yesterdayOfToday;

  const nextTasks = sortTasks(tasks.filter((t) => !t.completed));
  const nextReminders = sortReminders(reminders.filter((r) => !r.completed || r.ringing));

  return {
    tasks: nextTasks,
    reminders: nextReminders,
    stats: {
      date: todayStr,
      streak: isStreakAlive ? reconciledStats.streak : 0,
      lastActiveDate: reconciledStats.lastActiveDate,
      focusedMinutesToday: 0,
      completedTasksArchivedToday: 0,
    },
  };
}

function createInitialFocus(): FocusSession {
  const durationMs = DEFAULT_FOCUS_MINUTES * 60_000;
  return {
    isActive: false,
    isPaused: false,
    phase: 'focus',
    focusMinutes: DEFAULT_FOCUS_MINUTES,
    breakMinutes: DEFAULT_BREAK_MINUTES,
    durationMs,
    endTimeMs: null,
    remainingMs: durationMs,
    justCompletedPhase: null,
  };
}

function createInitialStats(todayStr = getLocalDateString()): DailyStats {
  return {
    date: todayStr,
    streak: 0,
    lastActiveDate: null,
    focusedMinutesToday: 0,
    completedTasksArchivedToday: 0,
  };
}

function createInitialIsland(): IslandState {
  return {
    isExpanded: false,
    isPinned: false,
    isCommandOpen: false,
    activeTab: 'tasks',
    auraMode: 'shikai',
    isMuted: false,
  };
}

function isValidTab(value: unknown): value is IslandTab {
  return value === 'focus' || value === 'tasks' || value === 'reminders';
}

function sanitizeTasks(raw: unknown): Task[] {
  if (!Array.isArray(raw)) return [];
  const valid: Task[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    if (typeof candidate.id !== 'string' || typeof candidate.title !== 'string') continue;
    const title = candidate.title.trim();
    if (!title) continue;
    const priority: Priority = candidate.priority === 'high' ? 'high' : 'normal';
    const completed = Boolean(candidate.completed);
    const createdAt =
      typeof candidate.createdAt === 'number' && Number.isFinite(candidate.createdAt)
        ? candidate.createdAt
        : Date.now();
    const completedAt =
      typeof candidate.completedAt === 'number' && Number.isFinite(candidate.completedAt)
        ? candidate.completedAt
        : undefined;
    valid.push({
      id: candidate.id,
      title,
      priority,
      completed,
      createdAt,
      ...(completedAt !== undefined ? { completedAt } : {}),
    });
  }
  return sortTasks(valid);
}

function sanitizeReminders(raw: unknown): Reminder[] {
  if (!Array.isArray(raw)) return [];
  const valid: Reminder[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    if (typeof candidate.id !== 'string' || typeof candidate.title !== 'string') continue;
    if (typeof candidate.time !== 'string') continue;
    const title = candidate.title.trim();
    const time = normalizeTimeHHMM(candidate.time);
    if (!title || !time) continue;
    const createdAt =
      typeof candidate.createdAt === 'number' && Number.isFinite(candidate.createdAt)
        ? candidate.createdAt
        : Date.now();
    const triggeredDate =
      typeof candidate.triggeredDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(candidate.triggeredDate)
        ? candidate.triggeredDate
        : undefined;
    const snoozedUntilMs =
      typeof candidate.snoozedUntilMs === 'number' && Number.isFinite(candidate.snoozedUntilMs)
        ? candidate.snoozedUntilMs
        : undefined;
    const completed = Boolean(candidate.completed);
    const ringing = completed ? false : Boolean(candidate.ringing);
    valid.push({
      id: candidate.id,
      title,
      time,
      ringing,
      completed,
      createdAt,
      ...(triggeredDate !== undefined ? { triggeredDate } : {}),
      ...(snoozedUntilMs !== undefined ? { snoozedUntilMs } : {}),
    });
  }
  return sortReminders(valid);
}

function sanitizeStats(raw: unknown, fallbackDate: string): DailyStats {
  if (!raw || typeof raw !== 'object') {
    return createInitialStats(fallbackDate);
  }
  const candidate = raw as Record<string, unknown>;
  const date =
    typeof candidate.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(candidate.date)
      ? candidate.date
      : fallbackDate;
  const streak =
    typeof candidate.streak === 'number' && Number.isFinite(candidate.streak) && candidate.streak >= 0
      ? Math.floor(candidate.streak)
      : 0;
  const lastActiveDate =
    typeof candidate.lastActiveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(candidate.lastActiveDate)
      ? candidate.lastActiveDate
      : null;
  const focusedMinutesToday =
    typeof candidate.focusedMinutesToday === 'number' &&
    Number.isFinite(candidate.focusedMinutesToday) &&
    candidate.focusedMinutesToday >= 0
      ? Math.round(candidate.focusedMinutesToday)
      : 0;
  const completedTasksArchivedToday =
    typeof candidate.completedTasksArchivedToday === 'number' &&
    Number.isFinite(candidate.completedTasksArchivedToday) &&
    candidate.completedTasksArchivedToday >= 0
      ? Math.floor(candidate.completedTasksArchivedToday)
      : 0;

  return {
    date,
    streak,
    lastActiveDate,
    focusedMinutesToday,
    completedTasksArchivedToday,
  };
}

function sanitizeShortcuts(raw: unknown): ShortcutSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SHORTCUTS };
  }
  const candidate = raw as Record<string, unknown>;
  const commandPalette =
    normalizeShortcutString(candidate.commandPalette) ?? DEFAULT_SHORTCUTS.commandPalette;
  const toggleVisibility =
    normalizeShortcutString(candidate.toggleVisibility) ?? DEFAULT_SHORTCUTS.toggleVisibility;

  if (commandPalette.toLowerCase() === toggleVisibility.toLowerCase()) {
    return { ...DEFAULT_SHORTCUTS };
  }

  return {
    commandPalette,
    toggleVisibility,
  };
}

export function computeReiatsuPercent(
  tasks: Task[],
  archivedToday: number,
  focus: FocusSession,
  auraMode: AuraMode
): number {
  if (auraMode === 'bankai' && focus.isActive) {
    if (focus.durationMs <= 0) return 0;
    const elapsed = Math.max(0, focus.durationMs - Math.max(0, focus.remainingMs));
    return Math.min(100, Math.max(0, Math.round((elapsed / focus.durationMs) * 100)));
  }

  const safeArchived = Math.max(0, archivedToday);
  const totalCount = tasks.length + safeArchived;
  if (totalCount === 0) return 0;

  let completedInList = 0;
  for (let i = 0; i < tasks.length; i += 1) {
    if (tasks[i].completed) completedInList += 1;
  }
  const completedCount = completedInList + safeArchived;
  return Math.min(100, Math.max(0, Math.round((completedCount / totalCount) * 100)));
}

export function formatDurationMMSS(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalSeconds = Math.ceil(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export const useGetsugaStore = create<GetsugaStore>()(
  persist(
    (set, get) => ({
      tasks: [],
      deletedCompletedBuffer: [],
      undoExpiresAtMs: null,
      reminders: [],
      focus: createInitialFocus(),
      stats: createInitialStats(),
      island: createInitialIsland(),
      shortcuts: { ...DEFAULT_SHORTCUTS },

      setExpanded: (expanded) => {
        const { island } = get();
        if (island.isExpanded === expanded) return;
        set({
          island: {
            ...island,
            isExpanded: expanded,
            ...(expanded ? {} : { isPinned: false }),
          },
        });
      },

      setPinned: (pinned) => {
        const { island } = get();
        if (island.isPinned === pinned && (!pinned || island.isExpanded)) return;
        set({
          island: {
            ...island,
            isPinned: pinned,
            ...(pinned ? { isExpanded: true } : {}),
          },
        });
      },

      collapseIsland: () => {
        const { island } = get();
        if (!island.isExpanded && !island.isPinned && !island.isCommandOpen) return;
        set({
          island: {
            ...island,
            isExpanded: false,
            isPinned: false,
            isCommandOpen: false,
          },
        });
      },

      setCommandOpen: (open) => {
        const { island } = get();
        if (open) {
          if (island.isCommandOpen && island.isExpanded && island.isPinned) return;
          set({
            island: {
              ...island,
              isCommandOpen: true,
              isExpanded: true,
              isPinned: true,
            },
          });
        } else {
          if (!island.isCommandOpen) return;
          set({
            island: {
              ...island,
              isCommandOpen: false,
            },
          });
        }
      },

      toggleCommandPalette: () => {
        const { island } = get();
        if (island.isCommandOpen) {
          set({
            island: {
              ...island,
              isCommandOpen: false,
              isPinned: false,
              isExpanded: false,
            },
          });
        } else {
          set({
            island: {
              ...island,
              isCommandOpen: true,
              isExpanded: true,
              isPinned: true,
            },
          });
        }
      },

      setActiveTab: (tab) => {
        const { island } = get();
        if (island.activeTab === tab) return;
        set({
          island: {
            ...island,
            activeTab: tab,
          },
        });
      },

      toggleMute: () => {
        const { island } = get();
        set({
          island: {
            ...island,
            isMuted: !island.isMuted,
          },
        });
      },

      setShortcuts: (nextShortcuts) => {
        const sanitized = sanitizeShortcuts(nextShortcuts);
        const { shortcuts } = get();
        if (
          shortcuts.commandPalette === sanitized.commandPalette &&
          shortcuts.toggleVisibility === sanitized.toggleVisibility
        ) {
          return;
        }
        set({ shortcuts: sanitized });
      },

      resetShortcuts: () => {
        const { shortcuts } = get();
        if (
          shortcuts.commandPalette === DEFAULT_SHORTCUTS.commandPalette &&
          shortcuts.toggleVisibility === DEFAULT_SHORTCUTS.toggleVisibility
        ) {
          return;
        }
        set({ shortcuts: { ...DEFAULT_SHORTCUTS } });
      },

      startFocus: (focusMinutes, breakMinutes) => {
        const state = get();
        const clampedFocus = clampInt(focusMinutes, 1, 180, DEFAULT_FOCUS_MINUTES);
        const defaultBreak =
          breakMinutes !== undefined
            ? breakMinutes
            : state.focus.breakMinutes || (clampedFocus >= 45 ? 10 : DEFAULT_BREAK_MINUTES);
        const clampedBreak = clampInt(defaultBreak, 1, 60, DEFAULT_BREAK_MINUTES);
        const durationMs = clampedFocus * 60_000;
        const nowMs = Date.now();

        set({
          focus: {
            isActive: true,
            isPaused: false,
            phase: 'focus',
            focusMinutes: clampedFocus,
            breakMinutes: clampedBreak,
            durationMs,
            endTimeMs: nowMs + durationMs,
            remainingMs: durationMs,
            justCompletedPhase: null,
          },
          island: {
            ...state.island,
            auraMode: 'bankai',
            isExpanded: false,
            isPinned: false,
            isCommandOpen: false,
          },
        });
      },

      pauseFocus: () => {
        const { focus } = get();
        if (!focus.isActive || focus.isPaused) return;
        const nowMs = Date.now();
        const remainingMs =
          focus.endTimeMs !== null ? Math.max(0, focus.endTimeMs - nowMs) : focus.remainingMs;

        set({
          focus: {
            ...focus,
            isPaused: true,
            endTimeMs: null,
            remainingMs,
          },
        });
      },

      resumeFocus: () => {
        const state = get();
        const { focus } = state;
        if (!focus.isActive || !focus.isPaused) return;
        const remainingMs = focus.remainingMs > 0 ? focus.remainingMs : focus.durationMs;
        const nowMs = Date.now();

        set({
          focus: {
            ...focus,
            isPaused: false,
            endTimeMs: nowMs + remainingMs,
            remainingMs,
            justCompletedPhase: null,
          },
          island:
            state.island.auraMode === 'bankai'
              ? state.island
              : { ...state.island, auraMode: 'bankai' },
        });
      },

      resetFocus: () => {
        const { focus } = get();
        const phaseMinutes = focus.phase === 'focus' ? focus.focusMinutes : focus.breakMinutes;
        const durationMs = phaseMinutes * 60_000;
        const nowMs = Date.now();

        if (focus.isActive && !focus.isPaused) {
          set({
            focus: {
              ...focus,
              durationMs,
              endTimeMs: nowMs + durationMs,
              remainingMs: durationMs,
              justCompletedPhase: null,
            },
          });
          return;
        }

        if (focus.isActive && focus.isPaused) {
          set({
            focus: {
              ...focus,
              durationMs,
              endTimeMs: null,
              remainingMs: durationMs,
              justCompletedPhase: null,
            },
          });
          return;
        }

        const focusDurationMs = focus.focusMinutes * 60_000;
        set({
          focus: {
            ...focus,
            isActive: false,
            isPaused: false,
            phase: 'focus',
            durationMs: focusDurationMs,
            endTimeMs: null,
            remainingMs: focusDurationMs,
            justCompletedPhase: null,
          },
        });
      },

      stopFocus: () => {
        const state = get();
        const durationMs = state.focus.focusMinutes * 60_000;
        set({
          focus: {
            ...state.focus,
            isActive: false,
            isPaused: false,
            phase: 'focus',
            durationMs,
            endTimeMs: null,
            remainingMs: durationMs,
            justCompletedPhase: null,
          },
          island:
            state.island.auraMode === 'shikai'
              ? state.island
              : { ...state.island, auraMode: 'shikai' },
        });
      },

      skipFocusPhase: () => {
        const state = get();
        const nextPhase: FocusPhase = state.focus.phase === 'focus' ? 'break' : 'focus';
        const nextMinutes =
          nextPhase === 'focus' ? state.focus.focusMinutes : state.focus.breakMinutes;
        const durationMs = nextMinutes * 60_000;
        const nowMs = Date.now();
        const wasCompletionBanner = state.focus.justCompletedPhase !== null;

        set({
          focus: {
            ...state.focus,
            isActive: true,
            isPaused: false,
            phase: nextPhase,
            durationMs,
            endTimeMs: nowMs + durationMs,
            remainingMs: durationMs,
            justCompletedPhase: null,
          },
          island: {
            ...state.island,
            auraMode: 'bankai',
            ...(wasCompletionBanner
              ? { isExpanded: false, isPinned: false, isCommandOpen: false }
              : {}),
          },
        });
      },

      dismissFocusCompletion: () => {
        const state = get();
        if (state.focus.justCompletedPhase === null) return;
        const durationMs = state.focus.focusMinutes * 60_000;
        const hasRingingReminder = state.reminders.some((r) => r.ringing && !r.completed);

        set({
          focus: {
            ...state.focus,
            isActive: false,
            isPaused: false,
            phase: 'focus',
            durationMs,
            endTimeMs: null,
            remainingMs: durationMs,
            justCompletedPhase: null,
          },
          island: {
            ...state.island,
            auraMode: state.focus.isActive ? 'bankai' : 'shikai',
            ...(!hasRingingReminder && !state.island.isCommandOpen ? { isPinned: false } : {}),
          },
        });
      },

      setCustomFocusPreset: (focusMinutes, breakMinutes) => {
        const { focus } = get();
        const clampedFocus = clampInt(focusMinutes, 1, 180, focus.focusMinutes);
        const clampedBreak = clampInt(breakMinutes, 1, 60, focus.breakMinutes);

        if (focus.isActive) {
          set({
            focus: {
              ...focus,
              focusMinutes: clampedFocus,
              breakMinutes: clampedBreak,
            },
          });
          return;
        }

        const durationMs = clampedFocus * 60_000;
        set({
          focus: {
            ...focus,
            phase: 'focus',
            focusMinutes: clampedFocus,
            breakMinutes: clampedBreak,
            durationMs,
            endTimeMs: null,
            remainingMs: durationMs,
            justCompletedPhase: null,
          },
        });
      },

      addTask: (title, priority = 'normal') => {
        const trimmed = title.trim();
        if (!trimmed) return;
        const state = get();
        const newTask: Task = {
          id: generateId(),
          title: trimmed,
          priority: priority === 'high' ? 'high' : 'normal',
          completed: false,
          createdAt: Date.now(),
        };
        set({
          tasks: sortTasks([newTask, ...state.tasks]),
        });
      },

      toggleTask: (id) => {
        const state = get();
        const target = state.tasks.find((t) => t.id === id);
        if (!target) return;

        const nowMs = Date.now();
        const todayStr = getLocalDateString(new Date(nowMs));
        const nextCompleted = !target.completed;

        const updatedTasks = sortTasks(
          state.tasks.map((t) =>
            t.id === id
              ? {
                  ...t,
                  completed: nextCompleted,
                  completedAt: nextCompleted ? nowMs : undefined,
                }
              : t
          )
        );

        const nextStats = nextCompleted
          ? creditDailyActivity(state.stats, todayStr)
          : state.stats;

        set({
          tasks: updatedTasks,
          ...(nextStats !== state.stats ? { stats: nextStats } : {}),
        });
      },

      deleteTask: (id) => {
        const state = get();
        const filtered = state.tasks.filter((t) => t.id !== id);
        if (filtered.length === state.tasks.length) return;
        set({ tasks: filtered });
      },

      clearCompletedTasks: () => {
        const state = get();
        const completed = state.tasks.filter((t) => t.completed);
        if (completed.length === 0) return;

        const pending = state.tasks.filter((t) => !t.completed);
        set({
          tasks: pending,
          deletedCompletedBuffer: completed,
          undoExpiresAtMs: Date.now() + UNDO_WINDOW_MS,
          stats: {
            ...state.stats,
            completedTasksArchivedToday:
              state.stats.completedTasksArchivedToday + completed.length,
          },
        });
      },

      undoClearCompleted: () => {
        const state = get();
        if (state.deletedCompletedBuffer.length === 0) return;

        const existingIds = new Set(state.tasks.map((t) => t.id));
        const restored = state.deletedCompletedBuffer.filter((t) => !existingIds.has(t.id));

        set({
          tasks: sortTasks([...state.tasks, ...restored]),
          deletedCompletedBuffer: [],
          undoExpiresAtMs: null,
          stats: {
            ...state.stats,
            completedTasksArchivedToday: Math.max(
              0,
              state.stats.completedTasksArchivedToday - restored.length
            ),
          },
        });
      },

      expireUndoBuffer: () => {
        const state = get();
        if (state.deletedCompletedBuffer.length === 0 && state.undoExpiresAtMs === null) return;
        set({
          deletedCompletedBuffer: [],
          undoExpiresAtMs: null,
        });
      },

      addReminder: (title, time) => {
        const trimmed = title.trim();
        const normalizedTime = normalizeTimeHHMM(time);
        if (!trimmed || !normalizedTime) return;

        const state = get();
        const now = new Date();
        const todayStr = getLocalDateString(now);
        const currentHHMM = formatTimeHHMM(now);
        const alreadyPassedToday = normalizedTime < currentHHMM;

        const newReminder: Reminder = {
          id: generateId(),
          title: trimmed,
          time: normalizedTime,
          ringing: false,
          completed: false,
          createdAt: now.getTime(),
          ...(alreadyPassedToday ? { triggeredDate: todayStr } : {}),
        };

        set({
          reminders: sortReminders([...state.reminders, newReminder]),
        });
      },

      completeReminder: (id) => {
        const state = get();
        const target = state.reminders.find((r) => r.id === id);
        if (!target) return;

        const nowMs = Date.now();
        const todayStr = getLocalDateString(new Date(nowMs));
        const nextReminders = sortReminders(
          state.reminders.map((r) =>
            r.id === id
              ? {
                  ...r,
                  completed: true,
                  ringing: false,
                  snoozedUntilMs: undefined,
                  triggeredDate: todayStr,
                }
              : r
          )
        );

        const stillHasAlert =
          nextReminders.some((r) => r.ringing && !r.completed) ||
          state.focus.justCompletedPhase !== null;

        set({
          reminders: nextReminders,
          ...(!stillHasAlert && !state.island.isCommandOpen && target.ringing
            ? {
                island: {
                  ...state.island,
                  isPinned: false,
                },
              }
            : {}),
        });
      },

      snoozeReminder: (id, minutes = 10) => {
        const state = get();
        const target = state.reminders.find((r) => r.id === id);
        if (!target) return;

        const clampedMinutes = clampInt(minutes, 1, 240, 10);
        const snoozedUntilMs = Date.now() + clampedMinutes * 60_000;
        const snoozedTime = formatTimeHHMM(new Date(snoozedUntilMs));

        const nextReminders = sortReminders(
          state.reminders.map((r) =>
            r.id === id
              ? {
                  ...r,
                  time: snoozedTime,
                  ringing: false,
                  completed: false,
                  snoozedUntilMs,
                  triggeredDate: undefined,
                }
              : r
          )
        );

        const stillHasAlert =
          nextReminders.some((r) => r.ringing && !r.completed) ||
          state.focus.justCompletedPhase !== null;

        set({
          reminders: nextReminders,
          ...(!stillHasAlert && !state.island.isCommandOpen
            ? {
                island: {
                  ...state.island,
                  isExpanded: false,
                  isPinned: false,
                },
              }
            : {}),
        });
      },

      deleteReminder: (id) => {
        const state = get();
        const filtered = state.reminders.filter((r) => r.id !== id);
        if (filtered.length === state.reminders.length) return;
        set({ reminders: filtered });
      },

      toggleReminder: (id) => {
        const state = get();
        const target = state.reminders.find((r) => r.id === id);
        if (!target) return;

        const now = new Date();
        const todayStr = getLocalDateString(now);
        const currentHHMM = formatTimeHHMM(now);
        const nextCompleted = !target.completed;

        const nextReminders = sortReminders(
          state.reminders.map((r) => {
            if (r.id !== id) return r;
            if (nextCompleted) {
              return {
                ...r,
                completed: true,
                ringing: false,
                snoozedUntilMs: undefined,
                triggeredDate: todayStr,
              };
            }
            return {
              ...r,
              completed: false,
              ringing: false,
              snoozedUntilMs: undefined,
              triggeredDate: r.time < currentHHMM ? todayStr : undefined,
            };
          })
        );

        set({ reminders: nextReminders });
      },

      syncTick: (nowMs = Date.now()) => {
        const state = get();
        const nowDate = new Date(nowMs);
        const todayStr = getLocalDateString(nowDate);
        const currentHHMM = formatTimeHHMM(nowDate);

        let nextTasks = state.tasks;
        let nextReminders = state.reminders;
        let nextStats = state.stats;
        let nextFocus = state.focus;
        let nextIsland = state.island;
        let nextDeletedBuffer = state.deletedCompletedBuffer;
        let nextUndoExpires = state.undoExpiresAtMs;

        let didMutate = false;
        let focusCompleted: FocusPhase | null = null;
        const newlyRingingReminders: Reminder[] = [];

        // 1. Daily rollover check
        if (nextStats.date !== todayStr) {
          const rolled = applyDailyRollover(nextTasks, nextReminders, nextStats, todayStr);
          nextTasks = rolled.tasks;
          nextReminders = rolled.reminders;
          nextStats = rolled.stats;
          nextDeletedBuffer = [];
          nextUndoExpires = null;
          didMutate = true;
        }

        // 2. Undo buffer expiration check
        if (nextUndoExpires !== null && nowMs >= nextUndoExpires) {
          nextDeletedBuffer = [];
          nextUndoExpires = null;
          didMutate = true;
        }

        // 3. Due reminders check (zero allocations when none due)
        let hasDueReminder = false;
        for (let i = 0; i < nextReminders.length; i += 1) {
          const r = nextReminders[i];
          if (r.completed || r.ringing) continue;
          const isSnoozeDue = r.snoozedUntilMs !== undefined && nowMs >= r.snoozedUntilMs;
          const isScheduleDue =
            r.snoozedUntilMs === undefined &&
            r.triggeredDate !== todayStr &&
            currentHHMM >= r.time;
          if (isSnoozeDue || isScheduleDue) {
            hasDueReminder = true;
            break;
          }
        }

        if (hasDueReminder) {
          const updated: Reminder[] = [];
          for (let i = 0; i < nextReminders.length; i += 1) {
            const r = nextReminders[i];
            if (!r.completed && !r.ringing) {
              const isSnoozeDue = r.snoozedUntilMs !== undefined && nowMs >= r.snoozedUntilMs;
              const isScheduleDue =
                r.snoozedUntilMs === undefined &&
                r.triggeredDate !== todayStr &&
                currentHHMM >= r.time;
              if (isSnoozeDue || isScheduleDue) {
                const ringingReminder: Reminder = {
                  ...r,
                  ringing: true,
                  triggeredDate: todayStr,
                  snoozedUntilMs: undefined,
                };
                newlyRingingReminders.push(ringingReminder);
                updated.push(ringingReminder);
                continue;
              }
            }
            updated.push(r);
          }
          nextReminders = sortReminders(updated);
          nextIsland = {
            ...nextIsland,
            isExpanded: true,
            isPinned: true,
          };
          didMutate = true;
        }

        // 4. Focus timer delta check (quantized to whole display seconds)
        if (nextFocus.isActive && !nextFocus.isPaused && nextFocus.endTimeMs !== null) {
          const rawRemainingMs = Math.max(0, nextFocus.endTimeMs - nowMs);

          if (rawRemainingMs <= 0) {
            focusCompleted = nextFocus.phase;
            if (focusCompleted === 'focus') {
              const credited = creditDailyActivity(nextStats, todayStr);
              nextStats = {
                ...credited,
                focusedMinutesToday: credited.focusedMinutesToday + nextFocus.focusMinutes,
              };
            }
            nextFocus = {
              ...nextFocus,
              isActive: false,
              isPaused: false,
              endTimeMs: null,
              remainingMs: 0,
              justCompletedPhase: focusCompleted,
            };
            nextIsland = {
              ...nextIsland,
              auraMode: 'shikai',
              isExpanded: true,
              isPinned: true,
            };
            didMutate = true;
          } else {
            const quantizedRemainingMs = Math.ceil(rawRemainingMs / 1000) * 1000;
            if (quantizedRemainingMs !== nextFocus.remainingMs) {
              nextFocus = {
                ...nextFocus,
                remainingMs: quantizedRemainingMs,
              };
              didMutate = true;
            }
          }
        }

        if (!didMutate) {
          return IDLE_TICK_RESULT;
        }

        const patch: Partial<GetsugaStore> = {};
        if (nextFocus !== state.focus) patch.focus = nextFocus;
        if (nextTasks !== state.tasks) patch.tasks = nextTasks;
        if (nextReminders !== state.reminders) patch.reminders = nextReminders;
        if (nextStats !== state.stats) patch.stats = nextStats;
        if (nextIsland !== state.island) patch.island = nextIsland;
        if (nextDeletedBuffer !== state.deletedCompletedBuffer) {
          patch.deletedCompletedBuffer = nextDeletedBuffer;
        }
        if (nextUndoExpires !== state.undoExpiresAtMs) {
          patch.undoExpiresAtMs = nextUndoExpires;
        }

        set(patch);

        return {
          focusCompleted,
          newlyRingingReminders,
        };
      },

      exportBackupData: () => {
        const state = get();
        return {
          version: 1,
          exportedAt: new Date().toISOString(),
          tasks: state.tasks,
          reminders: state.reminders,
          stats: state.stats,
          isMuted: state.island.isMuted,
          shortcuts: { ...state.shortcuts },
        };
      },

      importBackupData: (data) => {
        if (!data || typeof data !== 'object') return false;
        const candidate = data as unknown as Record<string, unknown>;
        if (candidate.version !== 1) return false;
        if (!Array.isArray(candidate.tasks) || !Array.isArray(candidate.reminders)) return false;
        if (!candidate.stats || typeof candidate.stats !== 'object') return false;

        const todayStr = getLocalDateString();
        const sanitizedTasks = sanitizeTasks(candidate.tasks);
        const sanitizedReminders = sanitizeReminders(candidate.reminders);
        const sanitizedStats = sanitizeStats(candidate.stats, todayStr);
        const rolled = applyDailyRollover(
          sanitizedTasks,
          sanitizedReminders,
          sanitizedStats,
          todayStr
        );

        const state = get();
        const nextShortcuts =
          candidate.shortcuts && typeof candidate.shortcuts === 'object'
            ? sanitizeShortcuts(candidate.shortcuts)
            : state.shortcuts;

        set({
          tasks: rolled.tasks,
          reminders: rolled.reminders,
          stats: rolled.stats,
          deletedCompletedBuffer: [],
          undoExpiresAtMs: null,
          shortcuts: nextShortcuts,
          island: {
            ...state.island,
            isMuted: Boolean(candidate.isMuted),
          },
        });
        return true;
      },
    }),
    {
      name: STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state): PersistedGetsugaSlice => ({
        tasks: state.tasks,
        reminders: state.reminders,
        focus: state.focus,
        stats: state.stats,
        island: {
          activeTab: state.island.activeTab,
          isMuted: state.island.isMuted,
          auraMode: state.island.auraMode,
        },
        shortcuts: state.shortcuts,
      }),
      merge: (persistedState: unknown, currentState: GetsugaStore): GetsugaStore => {
        if (!persistedState || typeof persistedState !== 'object') {
          return currentState;
        }

        const raw = persistedState as Record<string, unknown>;
        const nowMs = Date.now();
        const todayStr = getLocalDateString(new Date(nowMs));

        const rawTasks = sanitizeTasks(raw.tasks);
        const rawReminders = sanitizeReminders(raw.reminders);
        let rawStats = sanitizeStats(raw.stats, todayStr);

        // Reconcile persisted FocusSession & recalculate remainingMs from endTimeMs - Date.now()
        let nextFocus = createInitialFocus();
        if (raw.focus && typeof raw.focus === 'object') {
          const f = raw.focus as Record<string, unknown>;
          const focusMinutes = clampInt(
            typeof f.focusMinutes === 'number' ? f.focusMinutes : DEFAULT_FOCUS_MINUTES,
            1,
            180,
            DEFAULT_FOCUS_MINUTES
          );
          const breakMinutes = clampInt(
            typeof f.breakMinutes === 'number' ? f.breakMinutes : DEFAULT_BREAK_MINUTES,
            1,
            60,
            DEFAULT_BREAK_MINUTES
          );
          const phase: FocusPhase = f.phase === 'break' ? 'break' : 'focus';
          const defaultDurationMs =
            (phase === 'focus' ? focusMinutes : breakMinutes) * 60_000;
          const durationMs =
            typeof f.durationMs === 'number' && f.durationMs > 0
              ? f.durationMs
              : defaultDurationMs;

          const wasActive = Boolean(f.isActive);
          const wasPaused = Boolean(f.isPaused);
          const endTimeMs =
            typeof f.endTimeMs === 'number' && Number.isFinite(f.endTimeMs) ? f.endTimeMs : null;

          if (wasActive && !wasPaused && endTimeMs !== null) {
            const remainingRaw = endTimeMs - nowMs;
            if (remainingRaw > 0) {
              nextFocus = {
                isActive: true,
                isPaused: false,
                phase,
                focusMinutes,
                breakMinutes,
                durationMs,
                endTimeMs,
                remainingMs: Math.ceil(remainingRaw / 1000) * 1000,
                justCompletedPhase: null,
              };
            } else {
              // Completed while app was closed: credit minutes on stored date before rollover
              if (phase === 'focus') {
                const credited = creditDailyActivity(rawStats, rawStats.date);
                rawStats = {
                  ...credited,
                  focusedMinutesToday: credited.focusedMinutesToday + focusMinutes,
                };
              }
              const idleDurationMs = focusMinutes * 60_000;
              nextFocus = {
                isActive: false,
                isPaused: false,
                phase: 'focus',
                focusMinutes,
                breakMinutes,
                durationMs: idleDurationMs,
                endTimeMs: null,
                remainingMs: idleDurationMs,
                justCompletedPhase: null,
              };
            }
          } else if (wasActive && wasPaused) {
            const savedRemaining =
              typeof f.remainingMs === 'number' && f.remainingMs > 0
                ? Math.min(durationMs, f.remainingMs)
                : durationMs;
            nextFocus = {
              isActive: true,
              isPaused: true,
              phase,
              focusMinutes,
              breakMinutes,
              durationMs,
              endTimeMs: null,
              remainingMs: savedRemaining,
              justCompletedPhase: null,
            };
          } else {
            const idleDurationMs = focusMinutes * 60_000;
            nextFocus = {
              isActive: false,
              isPaused: false,
              phase: 'focus',
              focusMinutes,
              breakMinutes,
              durationMs: idleDurationMs,
              endTimeMs: null,
              remainingMs: idleDurationMs,
              justCompletedPhase: null,
            };
          }
        }

        const rolled = applyDailyRollover(rawTasks, rawReminders, rawStats, todayStr);

        const rawIsland =
          raw.island && typeof raw.island === 'object'
            ? (raw.island as Record<string, unknown>)
            : {};

        const nextIsland: IslandState = {
          isExpanded: false,
          isPinned: false,
          isCommandOpen: false,
          activeTab: isValidTab(rawIsland.activeTab) ? rawIsland.activeTab : 'tasks',
          auraMode: nextFocus.isActive ? 'bankai' : 'shikai',
          isMuted: Boolean(rawIsland.isMuted),
        };

        return {
          ...currentState,
          tasks: rolled.tasks,
          reminders: rolled.reminders,
          stats: rolled.stats,
          focus: nextFocus,
          island: nextIsland,
          shortcuts: sanitizeShortcuts(raw.shortcuts),
          deletedCompletedBuffer: [],
          undoExpiresAtMs: null,
        };
      },
    }
  )
);
