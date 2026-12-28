import type { BackendModule } from '../context.ts';
import { notesModule } from './notes/notes.module.ts';

/** Modules métier de l'application. Voir docs/CREATE_NEW_APP.md pour en ajouter un. */
export const businessModules: BackendModule[] = [notesModule];
