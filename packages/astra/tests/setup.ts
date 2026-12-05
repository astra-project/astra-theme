// Register jest-dom on this package's own vitest. Its `/vitest` entry would
// resolve vitest as a peer, which in this workspace can be upstream's copy.
import * as matchers from '@testing-library/jest-dom/matchers';
import { expect } from 'vitest';

expect.extend(matchers);

// jsdom exposes <dialog> but not its modal lifecycle. Keep the shim narrowly
// faithful to the pieces astra-ui uses so detail handoff tests exercise the
// real RecordDialog rather than mocking the shared package.
if (typeof HTMLDialogElement !== 'undefined') {
  if (!HTMLDialogElement.prototype.showModal) {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    });
  }
  if (!HTMLDialogElement.prototype.close) {
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value(this: HTMLDialogElement) {
        if (!this.open) return;
        this.open = false;
        this.dispatchEvent(new Event('close'));
      },
    });
  }
}

// jsdom has no layout, so nothing ever resizes. The stock MyST table watches
// its width to offer scrolling, and only needs the observer to exist.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
