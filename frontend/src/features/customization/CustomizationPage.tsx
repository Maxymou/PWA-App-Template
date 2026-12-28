import { ImageUp, Trash2 } from 'lucide-react';
import { type ChangeEvent, useRef, useState } from 'react';
import { type Identity, type ThemeChoice, useIdentity } from '../../app/identity.tsx';
import { ApiError, api } from '../../lib/api.ts';
import { useSubmit } from '../../lib/hooks.ts';
import { Alert, Button, Card, Page, SelectField, TextArea, TextField, useConfirm, useToast } from '../../ui/index.ts';

type Payload = { customization: Identity };
const EDITABLE = [
  'name',
  'shortName',
  'description',
  'welcomeText',
  'organizationName',
  'supportEmail',
  'websiteUrl',
  'githubUrl',
  'primaryColor',
  'defaultTheme',
] as const;
type Values = Pick<Identity, (typeof EDITABLE)[number]>;

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const toValues = (identity: Identity) => Object.fromEntries(EDITABLE.map((key) => [key, identity[key]])) as Values;

type ImageFieldProps = {
  kind: 'logo' | 'icon';
  label: string;
  hint: string;
  preview: string | null;
  onChange: (identity: Identity, message: string) => void;
};

function ImageField({ kind, label, hint, preview, onChange }: ImageFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const toast = useToast();

  const run = async (action: () => Promise<Payload>, message: string) => {
    setPending(true);
    try {
      onChange((await action()).customization, message);
    } catch (error) {
      toast.error(error);
    } finally {
      setPending(false);
    }
  };
  const upload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error(new ApiError(413, 'PAYLOAD_TOO_LARGE', "L'image dépasse 2 Mo."));
      return;
    }
    void run(() => api.put<Payload>(`/app-customization/${kind}`, file), `${label} : image enregistrée.`);
  };

  return (
    <div className="image-field">
      <div className="image-preview">
        <img src={preview ?? '/icons/icon-192.png'} alt={`${label} actuel`} />
      </div>
      <div>
        <strong>{label}</strong>
        <p>{hint}</p>
        <div className="button-row">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            aria-label={label}
            onChange={upload}
          />
          <Button size="sm" icon={<ImageUp />} pending={pending} onClick={() => input.current?.click()}>
            Choisir une image
          </Button>
          {preview && (
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2 />}
              disabled={pending}
              onClick={() => run(() => api.delete<Payload>(`/app-customization/${kind}`), `${label} : image retirée.`)}
            >
              Retirer
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CustomizationPage() {
  const { identity, setIdentity } = useIdentity();
  const [values, setValues] = useState(() => toValues(identity));
  const confirm = useConfirm();
  const toast = useToast();

  const { submit, pending, error, fields } = useSubmit(async () => {
    const { customization } = await api.patch<Payload>('/app-customization', values);
    setIdentity(customization);
    setValues(toValues(customization));
    toast.success('Personnalisation enregistrée.');
  });

  // Une image s'enregistre seule : la saisie en cours dans le formulaire est conservée.
  const imageChanged = (next: Identity, message: string) => {
    setIdentity(next);
    toast.success(message);
  };

  const reset = async () => {
    const accepted = await confirm({
      title: 'Rétablir les valeurs par défaut ?',
      message: 'Les textes, la couleur, le logo et les icônes personnalisés seront supprimés.',
      confirmLabel: 'Rétablir',
      danger: true,
    });
    if (!accepted) return;
    try {
      const { customization } = await api.post<Payload>('/app-customization/reset');
      setIdentity(customization);
      setValues(toValues(customization));
      toast.success('Valeurs par défaut rétablies.');
    } catch (caught) {
      toast.error(caught);
    }
  };

  const bind = (key: keyof Values) => ({
    value: values[key],
    onChange: (event: { target: { value: string } }) => setValues({ ...values, [key]: event.target.value }),
    error: fields[key],
  });

  return (
    <Page title="Personnalisation" description="Ces réglages s'appliquent à tous les utilisateurs." narrow>
      <Card title="Images" description="PNG, JPEG ou WebP, 2 Mo maximum. Enregistrées dès leur sélection.">
        <ImageField
          kind="logo"
          label="Logo"
          hint="Affiché dans le menu et à la connexion."
          preview={identity.logoUrl}
          onChange={imageChanged}
        />
        <ImageField
          kind="icon"
          label="Icône de l'application"
          hint="Carrée, 512 × 512 pixels ou plus. Une application déjà installée peut garder l'ancienne."
          preview={identity.icons?.icon192 ?? null}
          onChange={imageChanged}
        />
      </Card>

      <form onSubmit={submit} className="page-form">
        {error && <Alert>{error}</Alert>}
        <Card title="Identité">
          <div className="form">
            <TextField label="Nom de l'application" maxLength={80} required {...bind('name')} />
            <TextField
              label="Nom court"
              hint="Sous l'icône et dans le menu. 12 caractères ou moins évitent une coupure."
              maxLength={24}
              required
              {...bind('shortName')}
            />
            <TextArea label="Description" maxLength={300} {...bind('description')} />
            <TextArea label="Texte d'accueil" maxLength={200} {...bind('welcomeText')} />
          </div>
        </Card>
        <Card title="Apparence">
          <div className="form form-columns">
            <TextField
              label="Couleur principale"
              type="color"
              hint="Ajustée automatiquement pour rester lisible."
              {...bind('primaryColor')}
            />
            <SelectField
              label="Thème par défaut"
              hint="Chacun peut choisir le sien dans ses paramètres."
              value={values.defaultTheme}
              onChange={(event) => setValues({ ...values, defaultTheme: event.target.value as ThemeChoice })}
              error={fields.defaultTheme}
            >
              <option value="system">Selon l'appareil</option>
              <option value="light">Clair</option>
              <option value="dark">Sombre</option>
            </SelectField>
          </div>
        </Card>
        <Card title="Contact">
          <div className="form form-columns">
            <TextField label="Organisation" maxLength={120} {...bind('organizationName')} />
            <TextField label="E-mail d'assistance" type="email" maxLength={160} {...bind('supportEmail')} />
            <TextField label="Site web" type="url" placeholder="https://" maxLength={240} {...bind('websiteUrl')} />
            <TextField label="Code source" type="url" placeholder="https://" maxLength={240} {...bind('githubUrl')} />
          </div>
        </Card>
        <div className="form-actions form-actions-split">
          <Button variant="ghost" onClick={reset}>
            Rétablir les valeurs par défaut
          </Button>
          <Button type="submit" variant="primary" pending={pending}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Page>
  );
}
