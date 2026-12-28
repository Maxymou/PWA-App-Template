import identity from '../../../app.config.json';

const dateTime = new Intl.DateTimeFormat(identity.locale, { dateStyle: 'medium', timeStyle: 'short' });
const relative = new Intl.RelativeTimeFormat(identity.locale, { numeric: 'auto' });
const number = new Intl.NumberFormat(identity.locale, { maximumFractionDigits: 1 });

export const formatDate = (value: string | null) => (value ? dateTime.format(new Date(value)) : 'Jamais');

export function formatRelative(value: string | null) {
  if (!value) return 'Jamais';
  const seconds = (new Date(value).getTime() - Date.now()) / 1000;
  const units = [
    ['day', 86_400],
    ['hour', 3600],
    ['minute', 60],
  ] as const;
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return "à l'instant";
}

export function formatBytes(bytes: number) {
  const units = ['o', 'Kio', 'Mio', 'Gio'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${number.format(value)} ${units[index]}`;
}

export function formatDuration(totalSeconds: number) {
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (days > 0) return `${days} j ${hours} h`;
  if (hours > 0) return `${hours} h ${minutes} min`;
  return minutes > 0 ? `${minutes} min` : `${Math.round(totalSeconds)} s`;
}
