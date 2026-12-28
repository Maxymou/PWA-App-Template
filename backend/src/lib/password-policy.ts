export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

// Mots de passe d'au moins 12 caractères très répandus, et bases courantes de variantes.
const COMMON = [
  'password',
  'motdepasse',
  'azerty',
  'qwerty',
  'administrateur',
  'administrator',
  'changeme',
  '123456789',
];

/** Renvoie la raison du refus, ou null si le mot de passe est acceptable. */
export function checkPassword(password: string, username = ''): string | null {
  if (password.length < PASSWORD_MIN) return `Le mot de passe doit contenir au moins ${PASSWORD_MIN} caractères.`;
  if (password.length > PASSWORD_MAX) return `Le mot de passe ne peut pas dépasser ${PASSWORD_MAX} caractères.`;
  if (new Set(password).size < 5) return 'Le mot de passe est trop répétitif.';

  const normalized = password.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (username.length >= 3 && normalized.includes(username.toLowerCase())) {
    return "Le mot de passe ne doit pas contenir l'identifiant.";
  }
  // Ce qui reste une fois le motif courant retiré doit être assez long pour compter.
  if (COMMON.some((word) => normalized.includes(word) && normalized.replaceAll(word, '').length < 8)) {
    return 'Le mot de passe est trop courant.';
  }
  return null;
}
