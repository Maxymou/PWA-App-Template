import path from 'node:path';
import { z } from 'zod';
import { checkPassword } from '../lib/password-policy.ts';

export class ConfigError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`Configuration invalide :\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

const booleanFlag = z.enum(['true', 'false']).transform((value) => value === 'true');

const envSchema = z.object({
  // Sans indication explicite, on applique les règles les plus strictes.
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  DATA_DIR: z.string().default('/data'),
  RUNTIME_PATH: z.string().default('/app/runtime'),
  PUBLIC_URL: z.url({ protocol: /^https?$/, error: 'doit être une URL http(s)' }).optional(),
  COOKIE_SECURE: z.enum(['auto', 'true', 'false']).default('auto'),
  SESSION_COOKIE_NAME: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,64}$/, 'ne peut contenir que des lettres, chiffres, « - » et « _ »')
    .default('app_session'),
  SESSION_TTL_HOURS: z.coerce
    .number()
    .positive()
    .max(24 * 365)
    .default(168),
  SESSION_IDLE_HOURS: z.coerce
    .number()
    .positive()
    .max(24 * 365)
    .default(24),
  ADMIN_USERNAME: z.string().default('admin'),
  ADMIN_PASSWORD: z.string().optional(),
  ADMIN_DISPLAY_NAME: z.string().max(80).default('Administrateur'),
  HOST_API_ENABLED: booleanFlag.default(false),
  HOST_API_SOCKET: z.string().default('/run/host-api/host-api.sock'),
  HOST_API_TOKEN: z.string().optional(),
  APP_REVISION: z.string().default('dev'),
});

const HOUR = 60 * 60 * 1000;
const PLACEHOLDER = /change-?me|replace-with|example|a-remplacer/i;

export type Config = ReturnType<typeof loadConfig>;

/** Lit et valide l'environnement. Lève ConfigError plutôt que de démarrer mal configuré. */
export function loadConfig(env: NodeJS.ProcessEnv) {
  // Docker Compose transmet une chaîne vide pour une variable non renseignée.
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const parsed = envSchema.safeParse(cleaned);
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((issue) => `${issue.path.join('.')} : ${issue.message}`));
  }

  const values = parsed.data;
  const problems: string[] = [];
  const isProduction = values.NODE_ENV === 'production';

  if (values.HOST_API_ENABLED) {
    const token = values.HOST_API_TOKEN ?? '';
    if (token.length < 32 || PLACEHOLDER.test(token)) {
      problems.push('HOST_API_TOKEN : 32 caractères aléatoires minimum quand HOST_API_ENABLED=true.');
    }
  }
  if (isProduction && values.PUBLIC_URL?.startsWith('https:') && values.COOKIE_SECURE === 'false') {
    problems.push('COOKIE_SECURE=false est interdit quand PUBLIC_URL est en HTTPS.');
  }
  if (problems.length > 0) throw new ConfigError(problems);

  const cookieSecure =
    values.COOKIE_SECURE === 'auto' && values.PUBLIC_URL?.startsWith('https:') ? 'true' : values.COOKIE_SECURE;

  return {
    environment: values.NODE_ENV,
    isProduction,
    port: values.PORT,
    logLevel: values.LOG_LEVEL,
    revision: values.APP_REVISION,
    publicUrl: values.PUBLIC_URL ? new URL(values.PUBLIC_URL) : null,
    paths: {
      database: path.join(values.DATA_DIR, 'app.db'),
      branding: path.join(values.RUNTIME_PATH, 'branding'),
      legacyUsers: cleaned.USER_DATA_PATH ?? path.join(values.DATA_DIR, 'users.json'),
      legacyCustomization: cleaned.APP_CUSTOMIZATION_PATH ?? path.join(values.RUNTIME_PATH, 'app-config.json'),
      legacyUploads: cleaned.APP_UPLOADS_PATH ?? path.join(values.RUNTIME_PATH, 'uploads'),
    },
    session: {
      cookieName: values.SESSION_COOKIE_NAME,
      cookieSecure,
      ttlMs: values.SESSION_TTL_HOURS * HOUR,
      idleMs: values.SESSION_IDLE_HOURS * HOUR,
      elevationMs: 10 * 60 * 1000,
    },
    initialAdmin: {
      username: values.ADMIN_USERNAME.trim().toLowerCase(),
      password: values.ADMIN_PASSWORD,
      displayName: values.ADMIN_DISPLAY_NAME.trim(),
    },
    hostApi: {
      enabled: values.HOST_API_ENABLED,
      socketPath: values.HOST_API_SOCKET,
      token: values.HOST_API_TOKEN ?? '',
    },
  };
}

/** Appelée uniquement quand la base ne contient encore aucun utilisateur. */
export function requireInitialAdmin(config: Config) {
  const { username, password, displayName } = config.initialAdmin;
  if (!password) {
    throw new ConfigError(['ADMIN_PASSWORD : requis pour créer le premier administrateur.']);
  }
  const problem = checkPassword(password, username);
  if (config.isProduction && (problem || PLACEHOLDER.test(password))) {
    throw new ConfigError([`ADMIN_PASSWORD : ${problem ?? "la valeur d'exemple doit être remplacée."}`]);
  }
  return { username, password, displayName };
}
