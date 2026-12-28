import { X } from 'lucide-react';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { Button, IconButton } from './Button.tsx';

type DialogProps = { title: string; onClose: () => void; children: ReactNode; dismissible?: boolean };

/** Modale native : le navigateur gère le piège de focus, Échap et l'inertie de l'arrière-plan. */
export function Dialog({ title, onClose, children, dismissible = true }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        {dismissible && (
          <IconButton label="Fermer" onClick={onClose}>
            <X />
          </IconButton>
        )}
      </header>
      {children}
    </dialog>
  );
}

export type ConfirmOptions = { title: string; message: ReactNode; confirmLabel: string; danger?: boolean };

const ConfirmContext = createContext<(options: ConfirmOptions) => Promise<boolean>>(async () => false);

/** `const confirm = useConfirm(); if (await confirm({ … })) …` */
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<(ConfirmOptions & { resolve: (accepted: boolean) => void }) | null>(null);
  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((resolve) => setRequest({ ...options, resolve })),
    [],
  );
  const answer = (accepted: boolean) => {
    request?.resolve(accepted);
    setRequest(null);
  };

  return (
    <ConfirmContext value={confirm}>
      {children}
      {request && (
        <Dialog title={request.title} onClose={() => answer(false)}>
          <p className="dialog-text">{request.message}</p>
          <footer>
            <Button onClick={() => answer(false)}>Annuler</Button>
            <Button variant={request.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>
              {request.confirmLabel}
            </Button>
          </footer>
        </Dialog>
      )}
    </ConfirmContext>
  );
}
