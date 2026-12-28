import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { ElevationPrompt } from '../src/features/auth/Elevation.tsx';
import { SessionProvider, useSession } from '../src/features/auth/session.tsx';
import { api } from '../src/lib/api.ts';
import { ConfirmProvider, PasswordField, useConfirm } from '../src/ui/index.ts';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function Trigger({ onAnswer }: { onAnswer: (accepted: boolean) => void }) {
  const confirm = useConfirm();
  const ask = async () => onAnswer(await confirm({ title: 'Sûr ?', message: 'Texte', confirmLabel: 'Oui' }));
  return (
    <button type="button" onClick={ask}>
      Demander
    </button>
  );
}

const Status = () => <p>{useSession().status}</p>;

describe('composants', () => {
  test('un champ en erreur est relié à son message', () => {
    render(<PasswordField label="Mot de passe" error="Trop court." />);
    const input = screen.getByLabelText('Mot de passe');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent).toBe('Trop court.');
  });

  test('la confirmation renvoie la réponse choisie', async () => {
    const answers: boolean[] = [];
    render(
      <ConfirmProvider>
        <Trigger onAnswer={(accepted) => answers.push(accepted)} />
      </ConfirmProvider>,
    );
    for (const choice of ['Oui', 'Annuler']) {
      await userEvent.click(screen.getByText('Demander'));
      await userEvent.click(await screen.findByText(choice));
    }
    await waitFor(() => expect(answers).toEqual([true, false]));
    expect(screen.queryByText('Sûr ?')).toBeNull();
  });
});

describe('session', () => {
  const renderSession = () =>
    render(
      <SessionProvider>
        <Status />
      </SessionProvider>,
    );

  test('un serveur injoignable ne déconnecte pas', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    renderSession();
    expect(await screen.findByText('unavailable')).toBeTruthy();
  });

  test('un refus 401 déconnecte', async () => {
    vi.stubGlobal('fetch', async () => json(401, { error: 'x', code: 'UNAUTHENTICATED' }));
    renderSession();
    expect(await screen.findByText('anonymous')).toBeTruthy();
  });

  test('une action sensible demande le mot de passe puis aboutit', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      if (url === '/api/auth/elevate') return json(200, { elevatedUntil: 'x' });
      return calls.length === 1 ? json(403, { error: 'x', code: 'ELEVATION_REQUIRED' }) : json(200, { ok: true });
    });
    render(<ElevationPrompt />);
    let result: Promise<unknown> = Promise.resolve();
    act(() => {
      result = api.post('/admin/users', {});
    });
    await userEvent.type(await screen.findByLabelText('Votre mot de passe'), 'secret');
    await userEvent.click(screen.getByText('Confirmer'));
    await expect(result).resolves.toEqual({ ok: true });
    expect(calls).toEqual(['/api/admin/users', '/api/auth/elevate', '/api/admin/users']);
  });
});
