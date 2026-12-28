import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// jsdom ne connaît ni la mise en page ni les modales natives.
window.matchMedia ??= vi.fn((media: string) => ({
  media,
  matches: false,
  addEventListener: () => {},
  removeEventListener: () => {},
})) as unknown as typeof window.matchMedia;
HTMLDialogElement.prototype.showModal ??= function showModal() {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function close() {
  this.open = false;
};

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});
