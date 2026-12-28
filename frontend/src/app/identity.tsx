import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import defaults from '../../../app.config.json';
import { api } from '../lib/api.ts';
import { accentPalette } from '../lib/color.ts';
import { storage } from '../lib/storage.ts';

export type ThemeChoice = 'system' | 'light' | 'dark';

export type Identity = {
  id: string;
  name: string;
  shortName: string;
  description: string;
  welcomeText: string;
  organizationName: string;
  supportEmail: string;
  websiteUrl: string;
  githubUrl: string;
  primaryColor: string;
  defaultTheme: ThemeChoice;
  logoUrl: string | null;
  icons: { icon192: string; icon512: string; maskable: string; apple: string } | null;
};

const IDENTITY_KEY = 'app:identity';
const THEME_KEY = 'app:theme';
// Fonds les plus défavorables à l'accent dans chaque thème (voir styles/tokens.css).
const ACCENT_SURFACE = { light: '#eaeeec', dark: '#252b29' };

const { background, locale: _locale, ...identityDefaults } = defaults;
const defaultIdentity: Identity = {
  ...identityDefaults,
  defaultTheme: identityDefaults.defaultTheme as ThemeChoice,
  logoUrl: null,
  icons: null,
};

/** L'identité est publique : la garder permet un affichage immédiat, même hors connexion. */
const readCachedIdentity = (): Identity => {
  try {
    return { ...defaultIdentity, ...JSON.parse(storage.get(IDENTITY_KEY) ?? '{}') };
  } catch {
    return defaultIdentity;
  }
};

type IdentityContextValue = {
  identity: Identity;
  setIdentity: (identity: Identity) => void;
  theme: ThemeChoice;
  setTheme: (theme: ThemeChoice) => void;
};
const IdentityContext = createContext<IdentityContextValue | null>(null);

export const useIdentity = () => {
  const value = useContext(IdentityContext);
  if (!value) throw new Error('useIdentity doit être utilisé dans IdentityProvider.');
  return value;
};

const applyTheme = (theme: 'light' | 'dark', primaryColor: string) => {
  const root = document.documentElement;
  const palette = accentPalette(primaryColor, ACCENT_SURFACE[theme]);
  root.dataset.theme = theme;
  root.style.setProperty('--accent', palette.solid);
  root.style.setProperty('--on-accent', palette.onSolid);
  root.style.setProperty('--accent-text', palette.text);
  root.style.setProperty('--bg', background[theme]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background[theme]);
};

export function IdentityProvider({ children }: { children: ReactNode }) {
  const [identity, setIdentityState] = useState(readCachedIdentity);
  const [choice, setChoice] = useState(() => storage.get(THEME_KEY) as ThemeChoice | null);
  const theme = choice ?? identity.defaultTheme;

  const setIdentity = useCallback((next: Identity) => {
    storage.set(IDENTITY_KEY, JSON.stringify(next));
    setIdentityState(next);
  }, []);
  const setTheme = useCallback((next: ThemeChoice) => {
    storage.set(THEME_KEY, next);
    setChoice(next);
  }, []);

  useEffect(() => {
    // En cas d'échec, la dernière identité connue reste affichée.
    api.get<{ customization: Identity }>('/app-customization').then(
      ({ customization }) => setIdentity(customization),
      () => {},
    );
  }, [setIdentity]);

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
      applyTheme(resolved, identity.primaryColor);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme, identity.primaryColor]);

  useEffect(() => {
    document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', identity.shortName);
  }, [identity.shortName]);

  const value = useMemo(() => ({ identity, setIdentity, theme, setTheme }), [identity, setIdentity, theme, setTheme]);
  return <IdentityContext value={value}>{children}</IdentityContext>;
}
