import crypto from 'node:crypto';
import { AppError } from './errors.ts';

type Params = { N: number; r: number; p: number };

// Paramètres recommandés par l'OWASP pour scrypt, dans la variante à 32 Mio de mémoire.
const CURRENT: Params = { N: 2 ** 15, r: 8, p: 3 };
// Valeurs par défaut de Node, utilisées par la V1 sans être inscrites dans le hachage.
const V1: Params = { N: 2 ** 14, r: 8, p: 1 };
const KEY_LENGTH = 64;

const MAX_PARALLEL = 3;
const MAX_WAITING = 50;
let running = 0;
const waiting: Array<() => void> = [];

/** Borne la mémoire et le CPU consommés par des connexions simultanées. */
async function limited<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) {
    if (waiting.length >= MAX_WAITING) {
      throw new AppError(503, 'BUSY', 'Le serveur est très sollicité. Réessayez dans un instant.');
    }
    // La place est transmise directement par la tâche qui se termine : running ne change pas.
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else {
    running += 1;
  }
  try {
    return await task();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
}

const derive = (password: string, salt: string, params: Params) =>
  limited(
    () =>
      new Promise<Buffer>((resolve, reject) => {
        const options = { ...params, maxmem: 256 * params.N * params.r };
        crypto.scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, options, (error, key) =>
          error ? reject(error) : resolve(key),
        );
      }),
  );

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await derive(password, salt, CURRENT);
  return ['scrypt', CURRENT.N, CURRENT.r, CURRENT.p, salt, key.toString('hex')].join('$');
}

const parse = (stored: string) => {
  const parts = stored.split('$');
  if (parts[0] !== 'scrypt') return null;
  if (parts.length === 3) return { params: V1, salt: parts[1] ?? '', key: Buffer.from(parts[2] ?? '', 'hex') };
  if (parts.length !== 6) return null;
  const params = { N: Number(parts[1]), r: Number(parts[2]), p: Number(parts[3]) };
  return { params, salt: parts[4] ?? '', key: Buffer.from(parts[5] ?? '', 'hex') };
};

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parse(stored);
  if (!parsed || parsed.key.length !== KEY_LENGTH) return false;
  const actual = await derive(password, parsed.salt, parsed.params);
  return crypto.timingSafeEqual(actual, parsed.key);
}

/** Vrai pour un hachage V1 ou des paramètres dépassés : à recalculer à la prochaine connexion. */
export const needsRehash = (stored: string) => !stored.startsWith(`scrypt$${CURRENT.N}$${CURRENT.r}$${CURRENT.p}$`);

export const isKnownHashFormat = (stored: string) => parse(stored)?.key.length === KEY_LENGTH;

const decoy = hashPassword(crypto.randomBytes(16).toString('hex'));

/** Coûte autant qu'une vraie vérification : le temps de réponse ne révèle pas si le compte existe. */
export async function verifyAgainstDecoy(password: string): Promise<false> {
  await verifyPassword(password, await decoy);
  return false;
}
