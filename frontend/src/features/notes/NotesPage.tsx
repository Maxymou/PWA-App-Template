import { NotebookPen, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../lib/api.ts';
import { formatRelative } from '../../lib/format.ts';
import { useResource, useSubmit } from '../../lib/hooks.ts';
import {
  Alert,
  Button,
  Card,
  Dialog,
  EmptyState,
  IconButton,
  Page,
  Resource,
  TextArea,
  TextField,
  useConfirm,
  useToast,
} from '../../ui/index.ts';

type Note = { id: string; title: string; body: string; createdAt: string; updatedAt: string };

const loadNotes = () => api.get<{ notes: Note[] }>('/notes').then(({ notes }) => notes);

function NoteDialog({ note, onClose, onSaved }: { note: Note | null; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(note?.title ?? '');
  const [body, setBody] = useState(note?.body ?? '');
  const { submit, pending, error, fields } = useSubmit(async () => {
    if (note) await api.put(`/notes/${note.id}`, { title, body });
    else await api.post('/notes', { title, body });
    onSaved();
  });

  return (
    <Dialog title={note ? 'Modifier la note' : 'Nouvelle note'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        {error && <Alert>{error}</Alert>}
        <TextField
          label="Titre"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          error={fields.title}
          maxLength={120}
          required
        />
        <TextArea
          label="Contenu"
          rows={6}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          error={fields.body}
          maxLength={5000}
        />
        <footer>
          <Button onClick={onClose}>Annuler</Button>
          <Button type="submit" variant="primary" pending={pending}>
            Enregistrer
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}

export default function NotesPage() {
  const notes = useResource(loadNotes);
  const [editing, setEditing] = useState<Note | 'new' | null>(null);
  const confirm = useConfirm();
  const toast = useToast();

  const remove = async (note: Note) => {
    const accepted = await confirm({
      title: 'Supprimer la note ?',
      message: `« ${note.title} » sera définitivement supprimée.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!accepted) return;
    try {
      await api.delete(`/notes/${note.id}`);
      toast.success('Note supprimée.');
      await notes.reload();
    } catch (error) {
      toast.error(error);
    }
  };

  const newButton = (
    <Button variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>
      Nouvelle note
    </Button>
  );

  return (
    <Page title="Notes" description="Visibles par vous seul." actions={notes.data?.length ? newButton : undefined}>
      <Resource resource={notes}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState icon={NotebookPen} title="Aucune note" action={newButton}>
              Créez votre première note pour la retrouver ici.
            </EmptyState>
          ) : (
            <div className="card-grid">
              {items.map((note) => (
                <Card key={note.id} className="note">
                  <h2>{note.title}</h2>
                  {note.body && <p>{note.body}</p>}
                  <footer>
                    <time dateTime={note.updatedAt}>{formatRelative(note.updatedAt)}</time>
                    <IconButton label={`Modifier « ${note.title} »`} onClick={() => setEditing(note)}>
                      <Pencil />
                    </IconButton>
                    <IconButton label={`Supprimer « ${note.title} »`} onClick={() => remove(note)}>
                      <Trash2 />
                    </IconButton>
                  </footer>
                </Card>
              ))}
            </div>
          )
        }
      </Resource>
      {editing && (
        <NoteDialog
          note={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast.success('Note enregistrée.');
            void notes.reload();
          }}
        />
      )}
    </Page>
  );
}
