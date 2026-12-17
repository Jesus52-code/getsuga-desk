export type Priority = 'high' | 'normal';
export type IslandTab = 'focus' | 'tasks' | 'reminders';
export type AuraMode = 'shikai' | 'bankai';
export type FocusPhase = 'focus' | 'break';

export interface Task {
  id: string;
  title: string;
  priority: Priority;
  completed: boolean;
  createdAt: number;
  completedAt?: number;
}

export interface Reminder {
  id: string;
  title: string;
  time: string; // "HH:mm"
  triggeredDate?: string; // "YYYY-MM-DD"
  ringing: boolean;
  completed: boolean;
  snoozedUntilMs?: number;
  createdAt: number;
}

export interface FocusSession {
  isActive: boolean;
  isPaused: boolean;
  phase: FocusPhase;
  focusMinutes: number;
  breakMinutes: number;
  durationMs: number;
  endTimeMs: number | null;
  remainingMs: number;
  justCompletedPhase: FocusPhase | null;
}

export interface DailyStats {
  date: string; // "YYYY-MM-DD"
  streak: number;
  lastActiveDate: string | null;
  focusedMinutesToday: number;
  completedTasksArchivedToday: number;
}

export interface IslandBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface IslandState {
  isExpanded: boolean;
  isPinned: boolean;
  isCommandOpen: boolean;
  activeTab: IslandTab;
  auraMode: AuraMode;
  isMuted: boolean;
}

export type ParsedCommand =
  | { kind: 'focus'; focusMinutes: number; breakMinutes: number; label: string }
  | { kind: 'reminder'; title: string; time: string; label: string }
  | { kind: 'task'; title: string; priority: Priority; label: string };

export interface ShortcutSettings {
  commandPalette: string;
  toggleVisibility: string;
}

export interface GetsugaBackupData {
  version: 1;
  exportedAt: string;
  tasks: Task[];
  reminders: Reminder[];
  stats: DailyStats;
  isMuted: boolean;
  shortcuts?: ShortcutSettings;
}
