import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import { notesModule } from './notes/notes.module.ts';

/** Module métier : une entrée suffit à créer sa route, son lien de menu et sa carte d'accueil. */
export type FrontendModule = {
  /** Identique à l'identifiant du module backend. */
  id: string;
  path: `/${string}`;
  label: string;
  description: string;
  icon: LucideIcon;
  /** Chargé à la demande, dans un fichier JavaScript séparé. */
  load: () => Promise<{ default: ComponentType }>;
  adminOnly?: boolean;
};

/** Modules métier de l'application. Voir docs/CREATE_NEW_APP.md pour en ajouter un. */
export const businessModules: FrontendModule[] = [notesModule];
