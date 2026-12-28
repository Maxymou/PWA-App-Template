const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 } as const;
export type LogLevel = keyof typeof LEVELS;
type Details = Record<string, unknown>;

const SENSITIVE_KEY = /password|token|secret|cookie|authorization/i;

const redact = (value: unknown, depth = 0): unknown => {
  if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack };
  if (value === null || typeof value !== 'object' || depth > 4) return value;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, SENSITIVE_KEY.test(key) ? '[masqué]' : redact(item, depth + 1)]),
  );
};

export type Logger = ReturnType<typeof createLogger>;

/** Journal structuré : une ligne JSON par évènement, valeurs sensibles masquées. */
export function createLogger(level: LogLevel, write: (line: string) => void = (line) => process.stdout.write(line)) {
  const log = (entryLevel: LogLevel, message: string, details: Details = {}) => {
    if (LEVELS[entryLevel] < LEVELS[level]) return;
    write(
      `${JSON.stringify({ time: new Date().toISOString(), level: entryLevel, message, ...(redact(details) as Details) })}\n`,
    );
  };
  return {
    debug: (message: string, details?: Details) => log('debug', message, details),
    info: (message: string, details?: Details) => log('info', message, details),
    warn: (message: string, details?: Details) => log('warn', message, details),
    error: (message: string, details?: Details) => log('error', message, details),
    /** Évènement de sécurité : qui a fait quoi, sur quoi. */
    audit: (event: string, details?: Details) => log('info', `audit:${event}`, { audit: true, ...details }),
  };
}
