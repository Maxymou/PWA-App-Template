/** localStorage peut être désactivé ou plein : l'application doit fonctionner sans lui. */
export const storage = {
  get(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Préférence non mémorisée : sans conséquence.
    }
  },
};
