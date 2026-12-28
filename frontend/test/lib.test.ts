import { describe, expect, test } from 'vitest';
import { navigationFor } from '../src/app/navigation.ts';
import type { User } from '../src/features/auth/session.tsx';
import { parseLogLine } from '../src/features/maintenance/Logs.tsx';
import { accentPalette, contrast } from '../src/lib/color.ts';
import { formatBytes, formatDuration } from '../src/lib/format.ts';

describe('couleur principale', () => {
  test('calcule le contraste WCAG', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 1);
  });

  test("reste lisible quelle que soit la couleur choisie par l'administrateur", () => {
    const levels = ['00', '33', '66', '99', 'cc', 'ff'];
    const colors = levels.flatMap((r) => levels.flatMap((g) => levels.map((b) => `#${r}${g}${b}`)));
    for (const surface of ['#eaeeec', '#252b29']) {
      for (const color of colors) {
        const palette = accentPalette(color, surface);
        expect(contrast(palette.onSolid, palette.solid), `bouton ${color}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(palette.text, surface), `texte ${color} sur ${surface}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(palette.solid, surface), `forme ${color} sur ${surface}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe('formats', () => {
  test('tailles et durées', () => {
    expect(formatBytes(512)).toBe('512 o');
    expect(formatBytes(1536)).toBe('1,5 Kio');
    expect(formatDuration(42)).toBe('42 s');
    expect(formatDuration(3 * 86_400 + 7200)).toBe('3 j 2 h');
  });

  test('journaux JSON et texte', () => {
    expect(parseLogLine('{"time":"2026-01-01T10:00:00Z","level":"warn","message":"Lent","ms":12}')).toEqual({
      time: '2026-01-01T10:00:00Z',
      level: 'warn',
      text: 'Lent ms=12',
    });
    expect(parseLogLine('2026/01/01 [error] upstream').level).toBe('error');
    expect(parseLogLine('{"autre":1}').text).toBe('{"autre":1}');
  });
});

describe('navigation', () => {
  const paths = (role: User['role']) =>
    navigationFor({ role } as User).flatMap((section) => section.items.map((item) => item.path));

  test("masque l'administration aux utilisateurs", () => {
    expect(paths('user')).toEqual(['/', '/notes', '/settings', '/about']);
    expect(paths('admin')).toContain('/admin/users');
  });
});
