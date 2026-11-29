// Regras da agenda da extração do SAP, sem dependências (testáveis isoladamente).

export const automationTimeZone = process.env.ROUTINES_TIMEZONE || "America/Cuiaba";
// Um horário agendado continua valendo por esta janela depois da hora marcada,
// para o caso de o Power Automate consultar alguns minutos depois.
export const slotWindowMinutes = 60;
// Extração sem retorno depois deste tempo deixa de bloquear novas execuções.
export const staleRunMinutes = 120;

export const defaultSettings = Object.freeze({
  paused: false,
  pausedSources: [],
  schedule: { enabled: false, weekdays: [1, 2, 3, 4, 5], times: ["05:30"] },
});

const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function normalizeSettings(input, sourceKeys = []) {
  const value = input && typeof input === "object" ? input : {};
  const schedule = value.schedule && typeof value.schedule === "object" ? value.schedule : {};
  const weekdays = Array.isArray(schedule.weekdays) ? schedule.weekdays : defaultSettings.schedule.weekdays;
  const times = Array.isArray(schedule.times) ? schedule.times : defaultSettings.schedule.times;
  const allowed = new Set(sourceKeys);
  return {
    paused: value.paused === true,
    pausedSources: [...new Set((Array.isArray(value.pausedSources) ? value.pausedSources : []).map(String))]
      .filter((key) => !sourceKeys.length || allowed.has(key))
      .sort(),
    schedule: {
      enabled: schedule.enabled === true,
      weekdays: [...new Set(weekdays.map(Number))].filter((day) => Number.isInteger(day) && day >= 0 && day <= 6).sort(),
      times: [...new Set(times.map((time) => String(time).trim()))].filter((time) => timePattern.test(time)).sort().slice(0, 8),
    },
  };
}

// Data, dia da semana e minuto do dia no fuso informado.
export function localClock(timeZone = automationTimeZone, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  const weekdays = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: weekdays[parts.weekday] ?? 0,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// Horários da agenda que estão valendo agora, como chaves únicas por dia.
export function dueSlots(settings, clock) {
  if (settings.paused || !settings.schedule.enabled || !settings.schedule.weekdays.includes(clock.weekday)) return [];
  return settings.schedule.times
    .filter((time) => clock.minutes >= toMinutes(time) && clock.minutes < toMinutes(time) + slotWindowMinutes)
    .map((time) => `agenda:${clock.date}:${time}`);
}

// Próximo horário agendado, para mostrar na tela ("seg 05:30").
export function nextSlot(settings, clock) {
  if (settings.paused || !settings.schedule.enabled || !settings.schedule.weekdays.length || !settings.schedule.times.length) return null;
  for (let offset = 0; offset <= 7; offset += 1) {
    const weekday = (clock.weekday + offset) % 7;
    if (!settings.schedule.weekdays.includes(weekday)) continue;
    const time = settings.schedule.times.find((candidate) => offset > 0 || toMinutes(candidate) > clock.minutes);
    if (time) return { daysAhead: offset, weekday, time };
  }
  return null;
}
