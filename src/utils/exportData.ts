import { getLocalDateString, useGetsugaStore } from '../store/useGetsugaStore';
import type {
  DailyStats,
  GetsugaBackupData,
  Priority,
  Reminder,
  ShortcutSettings,
  Task,
} from '../types/getsuga';
import { normalizeShortcutString } from './shortcuts';

export interface DailySummaryInput {
  tasks: Task[];
  stats: DailyStats;
  reminders?: Reminder[];
}

function resolveDailySummaryInput(
  first?: DailySummaryInput | Task[],
  statsArg?: DailyStats,
  remindersArg?: Reminder[]
): { tasks: Task[]; stats: DailyStats; reminders: Reminder[] } {
  if (Array.isArray(first)) {
    const storeState = useGetsugaStore.getState();
    return {
      tasks: first,
      stats: statsArg ?? storeState.stats,
      reminders: remindersArg ?? storeState.reminders,
    };
  }
  if (first && typeof first === 'object') {
    return {
      tasks: first.tasks,
      stats: first.stats,
      reminders: first.reminders ?? [],
    };
  }
  const state = useGetsugaStore.getState();
  return {
    tasks: state.tasks,
    stats: state.stats,
    reminders: state.reminders,
  };
}

export function formatDailyMarkdown(): string;
export function formatDailyMarkdown(snapshot: DailySummaryInput): string;
export function formatDailyMarkdown(
  tasks: Task[],
  stats: DailyStats,
  reminders?: Reminder[]
): string;
export function formatDailyMarkdown(
  first?: DailySummaryInput | Task[],
  statsArg?: DailyStats,
  remindersArg?: Reminder[]
): string {
  const { tasks, stats, reminders } = resolveDailySummaryInput(first, statsArg, remindersArg);

  const completedTasks = tasks.filter((t) => t.completed);
  const pendingTasks = tasks.filter((t) => !t.completed);
  const archivedCount = Math.max(0, stats.completedTasksArchivedToday);
  const totalCompletedCount = completedTasks.length + archivedCount;
  const totalTasksCount = tasks.length + archivedCount;
  const reiatsuPct =
    totalTasksCount > 0 ? Math.round((totalCompletedCount / totalTasksCount) * 100) : 0;

  const streakUnit = stats.streak === 1 ? 'día' : 'días';
  const lines: string[] = [
    `# Resumen Diario — Getsuga Desk (${stats.date})`,
    '',
    `- **Fecha:** ${stats.date}`,
    `- **Racha:** ${stats.streak} ${streakUnit}`,
    `- **Minutos Bankai:** ${stats.focusedMinutesToday} min`,
    `- **Progreso Reiatsu:** ${reiatsuPct}% (${totalCompletedCount}/${totalTasksCount})`,
    '',
    '## Tareas Completadas',
  ];

  if (completedTasks.length === 0 && archivedCount === 0) {
    lines.push('- *(Sin tareas completadas registradas hoy)*');
  } else {
    for (const task of completedTasks) {
      const badge = task.priority === 'high' ? ' *(Alta)*' : '';
      lines.push(`- [x] ${task.title}${badge}`);
    }
    if (archivedCount > 0) {
      const label = archivedCount === 1 ? 'tarea completada archivada' : 'tareas completadas archivadas';
      lines.push(`- [x] *(${archivedCount} ${label} previamente hoy)*`);
    }
  }

  lines.push('', '## Tareas Pendientes');
  if (pendingTasks.length === 0) {
    lines.push('- *(Sin tareas pendientes)*');
  } else {
    for (const task of pendingTasks) {
      const badge = task.priority === 'high' ? ' *(Alta)*' : '';
      lines.push(`- [ ] ${task.title}${badge}`);
    }
  }

  if (reminders.length > 0) {
    lines.push('', '## Recordatorios');
    for (const reminder of reminders) {
      const check = reminder.completed ? 'x' : ' ';
      lines.push(`- [${check}] ${reminder.time} — ${reminder.title}`);
    }
  }

  return lines.join('\n');
}

async function writeTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand below if clipboard API is restricted
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

export function copyDailyMarkdownToClipboard(): Promise<boolean>;
export function copyDailyMarkdownToClipboard(markdownText: string): Promise<boolean>;
export function copyDailyMarkdownToClipboard(snapshot: DailySummaryInput): Promise<boolean>;
export function copyDailyMarkdownToClipboard(
  tasks: Task[],
  stats: DailyStats,
  reminders?: Reminder[]
): Promise<boolean>;
export async function copyDailyMarkdownToClipboard(
  first?: string | DailySummaryInput | Task[],
  statsArg?: DailyStats,
  remindersArg?: Reminder[]
): Promise<boolean> {
  const markdown =
    typeof first === 'string'
      ? first
      : Array.isArray(first)
      ? formatDailyMarkdown(first, statsArg ?? useGetsugaStore.getState().stats, remindersArg)
      : first
      ? formatDailyMarkdown(first)
      : formatDailyMarkdown();

  return writeTextToClipboard(markdown);
}

export function downloadBackupJson(data?: GetsugaBackupData, filename?: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return;
  }

  const payload = data ?? useGetsugaStore.getState().exportBackupData();
  const safeDate = payload.stats?.date || getLocalDateString();
  const resolvedFilename = filename ?? `getsuga-desk-backup-${safeDate}.json`;

  const jsonContent = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = resolvedFilename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1_000);
}

function isValidTimeHHMM(value: string): boolean {
  const match = value.trim().match(/^(\d{2}):(\d{2})$/);
  if (!match) return false;
  const h = Number(match[1]);
  const m = Number(match[2]);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

function normalizeTimeForImport(value: string): string | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  const padded = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  return isValidTimeHHMM(padded) ? padded : null;
}

export function parseBackupJson(raw: string): GetsugaBackupData | null {
  if (typeof raw !== 'string' || !raw.trim()) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') {
    return null;
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1) {
    return null;
  }
  if (!Array.isArray(obj.tasks) || !Array.isArray(obj.reminders)) {
    return null;
  }
  if (!obj.stats || typeof obj.stats !== 'object') {
    return null;
  }

  const tasks: Task[] = [];
  for (const item of obj.tasks) {
    if (!item || typeof item !== 'object') return null;
    const t = item as Record<string, unknown>;
    if (typeof t.id !== 'string' || typeof t.title !== 'string' || !t.title.trim()) {
      return null;
    }
    const priority: Priority = t.priority === 'high' ? 'high' : 'normal';
    const completed = Boolean(t.completed);
    const createdAt =
      typeof t.createdAt === 'number' && Number.isFinite(t.createdAt)
        ? t.createdAt
        : Date.now();
    const completedAt =
      typeof t.completedAt === 'number' && Number.isFinite(t.completedAt)
        ? t.completedAt
        : undefined;
    tasks.push({
      id: t.id,
      title: t.title.trim(),
      priority,
      completed,
      createdAt,
      ...(completedAt !== undefined ? { completedAt } : {}),
    });
  }

  const reminders: Reminder[] = [];
  for (const item of obj.reminders) {
    if (!item || typeof item !== 'object') return null;
    const r = item as Record<string, unknown>;
    if (
      typeof r.id !== 'string' ||
      typeof r.title !== 'string' ||
      !r.title.trim() ||
      typeof r.time !== 'string'
    ) {
      return null;
    }
    const normalizedTime = normalizeTimeForImport(r.time);
    if (!normalizedTime) return null;

    const createdAt =
      typeof r.createdAt === 'number' && Number.isFinite(r.createdAt)
        ? r.createdAt
        : Date.now();
    const triggeredDate =
      typeof r.triggeredDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.triggeredDate)
        ? r.triggeredDate
        : undefined;
    const snoozedUntilMs =
      typeof r.snoozedUntilMs === 'number' && Number.isFinite(r.snoozedUntilMs)
        ? r.snoozedUntilMs
        : undefined;
    const completed = Boolean(r.completed);
    const ringing = completed ? false : Boolean(r.ringing);

    reminders.push({
      id: r.id,
      title: r.title.trim(),
      time: normalizedTime,
      ringing,
      completed,
      createdAt,
      ...(triggeredDate !== undefined ? { triggeredDate } : {}),
      ...(snoozedUntilMs !== undefined ? { snoozedUntilMs } : {}),
    });
  }

  const rawStats = obj.stats as Record<string, unknown>;
  const fallbackDate = getLocalDateString();
  const date =
    typeof rawStats.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawStats.date)
      ? rawStats.date
      : fallbackDate;
  const streak =
    typeof rawStats.streak === 'number' &&
    Number.isFinite(rawStats.streak) &&
    rawStats.streak >= 0
      ? Math.floor(rawStats.streak)
      : 0;
  const lastActiveDate =
    typeof rawStats.lastActiveDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(rawStats.lastActiveDate)
      ? rawStats.lastActiveDate
      : null;
  const focusedMinutesToday =
    typeof rawStats.focusedMinutesToday === 'number' &&
    Number.isFinite(rawStats.focusedMinutesToday) &&
    rawStats.focusedMinutesToday >= 0
      ? Math.round(rawStats.focusedMinutesToday)
      : 0;
  const completedTasksArchivedToday =
    typeof rawStats.completedTasksArchivedToday === 'number' &&
    Number.isFinite(rawStats.completedTasksArchivedToday) &&
    rawStats.completedTasksArchivedToday >= 0
      ? Math.floor(rawStats.completedTasksArchivedToday)
      : 0;

  let parsedShortcuts: ShortcutSettings | undefined;
  if (obj.shortcuts && typeof obj.shortcuts === 'object') {
    const rawShortcuts = obj.shortcuts as Record<string, unknown>;
    const cmd = normalizeShortcutString(rawShortcuts.commandPalette);
    const vis = normalizeShortcutString(rawShortcuts.toggleVisibility);
    if (cmd && vis && cmd.toLowerCase() !== vis.toLowerCase()) {
      parsedShortcuts = {
        commandPalette: cmd,
        toggleVisibility: vis,
      };
    }
  }

  return {
    version: 1,
    exportedAt:
      typeof obj.exportedAt === 'string' && obj.exportedAt
        ? obj.exportedAt
        : new Date().toISOString(),
    tasks,
    reminders,
    stats: {
      date,
      streak,
      lastActiveDate,
      focusedMinutesToday,
      completedTasksArchivedToday,
    },
    isMuted: Boolean(obj.isMuted),
    ...(parsedShortcuts ? { shortcuts: parsedShortcuts } : {}),
  };
}
