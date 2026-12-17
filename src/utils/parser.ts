import type { ParsedCommand } from '../types/getsuga';

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function capitalizeFirst(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function cleanTaskTitle(raw: string): string {
  const stripped = raw
    .trim()
    .replace(/^[-:–—·\s]+/, '')
    .replace(/\s+$/, '');
  return capitalizeFirst(stripped);
}

function formatHHMMFromDate(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function normalizeClockParts(
  hourRaw: string,
  minuteRaw?: string,
  meridiemRaw?: string
): string | null {
  let hours = Number(hourRaw);
  const minutes = minuteRaw !== undefined && minuteRaw !== '' ? Number(minuteRaw) : 0;

  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (minutes < 0 || minutes > 59) return null;

  if (meridiemRaw) {
    const mer = meridiemRaw.toLowerCase().replace(/\./g, '');
    if (hours < 1 || hours > 12) return null;
    if (mer === 'pm' && hours < 12) hours += 12;
    if (mer === 'am' && hours === 12) hours = 0;
  }

  if (hours < 0 || hours > 23) return null;

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function parseFocusCommand(input: string): ParsedCommand | null {
  // Exact preset keywords ("Pomodoro", "Bankai", "Modo Bankai", "Enfoque", "Focus")
  if (/^(?:modo\s+)?(?:pomodoro|bankai|enfoque|focus)$/i.test(input)) {
    return {
      kind: 'focus',
      focusMinutes: 25,
      breakMinutes: 5,
      label: 'Modo Bankai · 25m / 5m',
    };
  }

  // Slash format: "Bankai 50/10", "Focus 25/5", "Enfoque 45 / 15 min"
  const slashMatch = input.match(
    /^(?:modo\s+)?(?:enfoque|focus|bankai|pomodoro)\s+(?:de\s+)?(\d{1,3})\s*\/\s*(\d{1,2})(?:\s*(?:min|mins|minutos|m))?$/i
  );
  if (slashMatch) {
    const focusMinutes = clampInt(Number(slashMatch[1]), 1, 180);
    const breakMinutes = clampInt(Number(slashMatch[2]), 1, 60);
    return {
      kind: 'focus',
      focusMinutes,
      breakMinutes,
      label: `Modo Bankai · ${focusMinutes}m / ${breakMinutes}m`,
    };
  }

  // Hour format (including voice): "Enfoque 1 hora", "Bankai una hora", "Focus media hora"
  const hourWordMatch = input.match(
    /^(?:modo\s+)?(?:enfoque|focus|bankai|pomodoro)\s+(?:de\s+)?(?:(media)\s+hora|(una|1|2|3)\s+horas?)$/i
  );
  if (hourWordMatch) {
    const focusMinutes = hourWordMatch[1]
      ? 30
      : hourWordMatch[2].toLowerCase() === 'una'
      ? 60
      : clampInt(Number(hourWordMatch[2]) * 60, 1, 180);
    const breakMinutes = focusMinutes >= 45 ? 10 : 5;
    return {
      kind: 'focus',
      focusMinutes,
      breakMinutes,
      label: `Modo Bankai · ${focusMinutes}m / ${breakMinutes}m`,
    };
  }

  // Minutes + optional break: "Enfoque 45 min", "Focus 25", "Enfoque 50 min descanso 10"
  const minutesMatch = input.match(
    /^(?:modo\s+)?(?:enfoque|focus|bankai|pomodoro)\s+(?:de\s+|por\s+)?(\d{1,3})\s*(?:min|mins|minutos|m)?(?:\s+(?:con\s+)?(?:descanso|break|pausa)(?:\s+de)?\s+(\d{1,2})\s*(?:min|mins|minutos|m)?)?$/i
  );
  if (minutesMatch) {
    const focusMinutes = clampInt(Number(minutesMatch[1]), 1, 180);
    const defaultBreak = focusMinutes >= 45 ? 10 : 5;
    const breakMinutes = minutesMatch[2]
      ? clampInt(Number(minutesMatch[2]), 1, 60)
      : defaultBreak;
    return {
      kind: 'focus',
      focusMinutes,
      breakMinutes,
      label: `Modo Bankai · ${focusMinutes}m / ${breakMinutes}m`,
    };
  }

  return null;
}

function computeRelativeDurationMinutes(
  amountRaw: string | undefined,
  unitRaw: string | undefined,
  specialPhrase?: string
): number | null {
  if (specialPhrase) {
    const lower = specialPhrase.toLowerCase();
    if (lower === 'media hora') return 30;
    if (lower === 'una hora' || lower === 'un hora') return 60;
    if (lower === 'un minuto') return 1;
  }
  if (!amountRaw) return null;
  const amount = Number(amountRaw);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const unit = (unitRaw ?? 'min').toLowerCase();
  const multiplier = /^h(?:ora|oras|r|rs)?$/.test(unit) ? 60 : 1;
  return clampInt(amount * multiplier, 1, 24 * 60);
}

function parseReminderCommand(input: string, now: Date): ParsedCommand | null {
  const reminderKeywordPrefix =
    /^(?:recordarme|recordar|recu[eé]rdame|aviso|avisarme|alarma)\b\s*[:,-]?\s*(.+)$/i;
  const keywordMatch = input.match(reminderKeywordPrefix);

  if (keywordMatch) {
    const body = keywordMatch[1].trim();

    // 1a. Relative first: "en 15 min revisar horno" / "en media hora llamar"
    const relFirst = body.match(
      /^en\s+(?:(media\s+hora|una\s+hora|un\s+minuto)|(\d{1,3})\s*(min|mins|minutos?|m|h|hr|hrs|horas?))\s*[,:-]?\s+(.+)$/i
    );
    if (relFirst) {
      const deltaMinutes = computeRelativeDurationMinutes(
        relFirst[2],
        relFirst[3],
        relFirst[1]
      );
      const title = cleanTaskTitle(relFirst[4]);
      if (deltaMinutes !== null && title) {
        const target = new Date(now.getTime() + deltaMinutes * 60_000);
        const time = formatHHMMFromDate(target);
        return {
          kind: 'reminder',
          title,
          time,
          label: `Recordatorio ${time} · ${title}`,
        };
      }
    }

    // 1b. Relative at end: "revisar horno en 15 min" / "reunión en media hora"
    const relEnd = body.match(
      /^(.+?)\s+en\s+(?:(media\s+hora|una\s+hora|un\s+minuto)|(\d{1,3})\s*(min|mins|minutos?|m|h|hr|hrs|horas?))$/i
    );
    if (relEnd) {
      const deltaMinutes = computeRelativeDurationMinutes(relEnd[3], relEnd[4], relEnd[2]);
      const title = cleanTaskTitle(relEnd[1]);
      if (deltaMinutes !== null && title) {
        const target = new Date(now.getTime() + deltaMinutes * 60_000);
        const time = formatHHMMFromDate(target);
        return {
          kind: 'reminder',
          title,
          time,
          label: `Recordatorio ${time} · ${title}`,
        };
      }
    }

    // 1c. Clock time first: "a las 9:30 llamar cliente" / "15:00 reunión" / "a las 6 pm entrenar"
    const timeFirst = body.match(
      /^(?:a\s+las?\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?:\s*(?:h|hs|hrs))?\s*[,:\-–]?\s+(.+)$/i
    );
    if (timeFirst) {
      const hasExplicitTimeMarker =
        /^a\s+las?\s+/i.test(body) || Boolean(timeFirst[2]) || Boolean(timeFirst[3]);
      if (hasExplicitTimeMarker) {
        const time = normalizeClockParts(timeFirst[1], timeFirst[2], timeFirst[3]);
        const title = cleanTaskTitle(timeFirst[4]);
        if (time && title) {
          return {
            kind: 'reminder',
            title,
            time,
            label: `Recordatorio ${time} · ${title}`,
          };
        }
      }
    }

    // 1d. Clock time at end: "entrenar a las 18:00" / "llamar cliente 9:30" / "entrenar a las 6 pm"
    const timeEnd = body.match(
      /^(.+?)\s+(?:(a\s+las?)\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?:\s*(?:h|hs|hrs))?$/i
    );
    if (timeEnd) {
      const hasExplicitTimeMarker =
        Boolean(timeEnd[2]) || Boolean(timeEnd[4]) || Boolean(timeEnd[5]);
      if (hasExplicitTimeMarker) {
        const time = normalizeClockParts(timeEnd[3], timeEnd[4], timeEnd[5]);
        const title = cleanTaskTitle(timeEnd[1]);
        if (time && title) {
          return {
            kind: 'reminder',
            title,
            time,
            label: `Recordatorio ${time} · ${title}`,
          };
        }
      }
    }
  }

  // 2. Leading HH:mm without keyword: "15:00 Reunión", "09:30 - Llamar cliente"
  const leadingClock = input.match(
    /^(\d{1,2}):(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:[-–—:]\s*|\s+)(.+)$/i
  );
  if (leadingClock) {
    const time = normalizeClockParts(leadingClock[1], leadingClock[2], leadingClock[3]);
    const title = cleanTaskTitle(leadingClock[4]);
    if (time && title) {
      return {
        kind: 'reminder',
        title,
        time,
        label: `Recordatorio ${time} · ${title}`,
      };
    }
  }

  return null;
}

function parseHighPriorityTask(input: string): ParsedCommand | null {
  // 1. Explicit bang tag anywhere: "!alta", "!urgente", "!importante", "!high"
  const bangRegex = /(?:^|\s)!(?:alta|urgente|importante|critica|crítica|high)(?=\s|$)/gi;
  if (bangRegex.test(input)) {
    const withoutBang = input
      .replace(/(?:^|\s)!(?:alta|urgente|importante|critica|crítica|high)(?=\s|$)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^(?:nueva\s+)?tarea\s*[:,-]?\s*/i, '');
    const title = cleanTaskTitle(withoutBang);
    if (title) {
      return {
        kind: 'task',
        title,
        priority: 'high',
        label: `Tarea Alta · ${title}`,
      };
    }
  }

  // 2. "Tarea urgente ...", "Tarea importante ...", "Tarea prioridad alta ..."
  const taskHighMatch = input.match(
    /^(?:nueva\s+)?tarea\s+(?:urgente|importante|cr[ií]tica|(?:de\s+)?prioridad\s+alta|alta\s+prioridad)\s*[:,\-–]?\s+(.+)$/i
  );
  if (taskHighMatch) {
    const title = cleanTaskTitle(taskHighMatch[1]);
    if (title) {
      return {
        kind: 'task',
        title,
        priority: 'high',
        label: `Tarea Alta · ${title}`,
      };
    }
  }

  // 3. "Urgente: enviar presupuesto", "Importante cerrar sprint", "Prioridad alta: ..."
  const urgentPrefixMatch = input.match(
    /^(?:urgente|importante|cr[ií]tico|cr[ií]tica|prioridad\s+alta|alta\s+prioridad)(?:\s*[:,\-–]\s*|\s+)(.+)$/i
  );
  if (urgentPrefixMatch) {
    const strippedTaskWord = urgentPrefixMatch[1].replace(/^tarea\s*[:,-]?\s+/i, '');
    const title = cleanTaskTitle(strippedTaskWord);
    if (title) {
      return {
        kind: 'task',
        title,
        priority: 'high',
        label: `Tarea Alta · ${title}`,
      };
    }
  }

  return null;
}

export function parseCommandInput(
  raw: string,
  now: Date = new Date()
): ParsedCommand | null {
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return null;
  }

  const focusCmd = parseFocusCommand(normalized);
  if (focusCmd) return focusCmd;

  const reminderCmd = parseReminderCommand(normalized, now);
  if (reminderCmd) return reminderCmd;

  const highTaskCmd = parseHighPriorityTask(normalized);
  if (highTaskCmd) return highTaskCmd;

  // Fallback: normal priority task, stripping optional "Tarea " prefix
  const strippedPrefix = normalized.replace(
    /^(?:(?:nueva|agregar|a[ñn]adir|crear)\s+)?tarea(?:\s*[:,\-–]\s*|\s+)/i,
    ''
  );
  const title = cleanTaskTitle(strippedPrefix || normalized);
  if (!title) return null;

  return {
    kind: 'task',
    title,
    priority: 'normal',
    label: `Tarea Normal · ${title}`,
  };
}
