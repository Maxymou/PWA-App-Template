import type { ComponentProps, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { Spinner } from './Spinner.tsx';

type Look = { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'md' | 'sm'; icon?: ReactNode };

const classes = ({ variant = 'secondary', size = 'md' }: Look, extra = '') =>
  `button button-${variant} button-${size} ${extra}`.trim();

export function Button({
  variant,
  size,
  icon,
  pending = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: Look & { pending?: boolean } & ComponentProps<'button'>) {
  return (
    <button
      type={type}
      className={classes({ variant, size }, className)}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...props}
    >
      {pending ? <Spinner /> : icon}
      {children}
    </button>
  );
}

export function ButtonLink({ variant, size, icon, className, children, ...props }: Look & LinkProps) {
  return (
    <Link className={classes({ variant, size }, className)} {...props}>
      {icon}
      {children}
    </Link>
  );
}

/** Bouton réduit à une icône. `label` est obligatoire : c'est son nom accessible et son info-bulle. */
export function IconButton({
  label,
  className = '',
  children,
  ...props
}: { label: string } & ComponentProps<'button'>) {
  return (
    <button type="button" className={`icon-button ${className}`.trim()} aria-label={label} title={label} {...props}>
      {children}
    </button>
  );
}
