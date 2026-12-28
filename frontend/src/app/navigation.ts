import { Gauge, House, Info, type LucideIcon, Palette, Settings, Users } from 'lucide-react';
import type { User } from '../features/auth/session.tsx';
import { businessModules } from '../features/modules.ts';

export type NavItem = { path: string; label: string; icon: LucideIcon; adminOnly?: boolean };
export type NavSection = { label: string; items: NavItem[] };

/** Seule définition du menu : barre latérale, rail tablette et barre mobile en dérivent. */
const sections: NavSection[] = [
  { label: 'Application', items: [{ path: '/', label: 'Accueil', icon: House }, ...businessModules] },
  {
    label: 'Administration',
    items: [
      { path: '/admin/users', label: 'Utilisateurs', icon: Users, adminOnly: true },
      { path: '/admin/customization', label: 'Personnalisation', icon: Palette, adminOnly: true },
      { path: '/admin/system', label: 'Système', icon: Gauge, adminOnly: true },
    ],
  },
  {
    label: 'Général',
    items: [
      { path: '/settings', label: 'Paramètres', icon: Settings },
      { path: '/about', label: 'À propos', icon: Info },
    ],
  },
];

export const navigationFor = (user: User): NavSection[] =>
  sections
    .map((section) => ({ ...section, items: section.items.filter((item) => !item.adminOnly || user.role === 'admin') }))
    .filter((section) => section.items.length > 0);
