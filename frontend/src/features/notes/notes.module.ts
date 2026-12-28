import { NotebookPen } from 'lucide-react';
import type { FrontendModule } from '../modules.ts';

export const notesModule: FrontendModule = {
  id: 'notes',
  path: '/notes',
  label: 'Notes',
  description: "Module d'exemple : des notes privées, propres à chaque utilisateur.",
  icon: NotebookPen,
  load: () => import('./NotesPage.tsx'),
};
