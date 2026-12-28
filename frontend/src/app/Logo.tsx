import { useIdentity } from './identity.tsx';

/** Logo personnalisé ou, à défaut, icône de l'application. Décoratif : le nom est toujours écrit à côté. */
export const Logo = () => {
  const { identity } = useIdentity();
  return <img className="logo" src={identity.logoUrl ?? identity.icons?.icon192 ?? '/icons/icon-192.png'} alt="" />;
};
