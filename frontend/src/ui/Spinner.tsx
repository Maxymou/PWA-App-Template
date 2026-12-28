import { LoaderCircle } from 'lucide-react';

export const Spinner = () => <LoaderCircle className="spinner" aria-hidden="true" />;

/** Attente d'une page ou de l'application entière. */
export const LoadingScreen = ({ label = 'Chargement…' }: { label?: string }) => (
  <div className="loading-screen" role="status">
    <Spinner />
    <span>{label}</span>
  </div>
);
