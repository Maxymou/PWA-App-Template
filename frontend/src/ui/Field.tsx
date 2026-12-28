import { Eye, EyeOff } from 'lucide-react';
import { type ComponentProps, type ReactNode, useId, useState } from 'react';
import { IconButton } from './Button.tsx';

type FieldProps = { label: string; hint?: ReactNode; error?: string };
type ControlProps = { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true };

/** Libellé, aide et erreur reliés au contrôle pour les lecteurs d'écran. */
function Field({ label, hint, error, children }: FieldProps & { children: (props: ControlProps) => ReactNode }) {
  const id = useId();
  const descriptionId = `${id}-description`;
  const described = error || hint;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({
        id,
        'aria-describedby': described ? descriptionId : undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {described && (
        <p id={descriptionId} className={error ? 'field-error' : 'field-hint'}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

export const TextField = ({ label, hint, error, ...props }: FieldProps & ComponentProps<'input'>) => (
  <Field label={label} hint={hint} error={error}>
    {(control) => <input className="input" {...control} {...props} />}
  </Field>
);

export const TextArea = ({ label, hint, error, ...props }: FieldProps & ComponentProps<'textarea'>) => (
  <Field label={label} hint={hint} error={error}>
    {(control) => <textarea className="input" rows={3} {...control} {...props} />}
  </Field>
);

export const SelectField = ({ label, hint, error, ...props }: FieldProps & ComponentProps<'select'>) => (
  <Field label={label} hint={hint} error={error}>
    {(control) => <select className="input" {...control} {...props} />}
  </Field>
);

export function PasswordField({ label, hint, error, ...props }: FieldProps & ComponentProps<'input'>) {
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <div className="input-group">
          <input className="input" type={visible ? 'text' : 'password'} {...control} {...props} />
          <IconButton
            label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            aria-pressed={visible}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </IconButton>
        </div>
      )}
    </Field>
  );
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string; icon?: ReactNode }>;
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="segmented">
      <legend>{label}</legend>
      <div>
        {options.map((option) => (
          <label key={option.value}>
            <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
            <span>
              {option.icon}
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
