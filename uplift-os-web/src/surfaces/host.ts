/**
 * Mount a surface (the website, the booking page, the artist calendar) in a shadow root.
 *
 * Like the desk workspace, a surface sizes itself to its host with container queries
 * (container name `srf`), so the same code fills a window or sits in a phone frame.
 * Renders are batched to one per microtask; `settled()` resolves once they are applied.
 */
import { render } from '../core/vdom.ts';
import type { Child } from '../core/vdom.ts';

export interface SurfaceHandle {
  readonly root: ShadowRoot;
  /** The element views render into (class `srf srf--<name>`). */
  readonly container: HTMLElement;
  /** Ask for a re-render. */
  invalidate(): void;
  settled(): Promise<void>;
  destroy(): void;
}

export interface MountShadowOptions {
  host: HTMLElement;
  /** Short name used in the container class: `srf srf--<name>`. */
  name: string;
  styles: string;
  /** Returns the whole view. Called on every render. */
  draw: () => Child;
  /** Runs after each render, e.g. to move focus. */
  afterRender?: () => void;
}

const sheets = new Map<string, CSSStyleSheet>();

function adopt(root: ShadowRoot, name: string, css: string): void {
  try {
    let sheet = sheets.get(name);
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      sheets.set(name, sheet);
    }
    root.adoptedStyleSheets = [sheet];
  } catch {
    const style = document.createElement('style');
    style.textContent = css;
    root.appendChild(style);
  }
}

export function mountShadow(options: MountShadowOptions): SurfaceHandle {
  const { host } = options;
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  adopt(root, options.name, options.styles);
  const container = document.createElement('div');
  container.className = `srf srf--${options.name}`;
  root.appendChild(container);

  // Links written as <a href="#"> act inside the surface; they never move the host page.
  container.addEventListener('click', (event) => {
    for (const node of event.composedPath()) {
      if (node === container) break;
      if (node instanceof HTMLAnchorElement && node.getAttribute('href') === '#') {
        event.preventDefault();
        break;
      }
    }
  });

  let scheduled = false;
  let destroyed = false;
  let waiters: Array<() => void> = [];

  function flush(): void {
    scheduled = false;
    if (destroyed) return;
    render(options.draw(), container);
    options.afterRender?.();
    const done = waiters;
    waiters = [];
    for (const resolve of done) resolve();
  }

  function invalidate(): void {
    if (scheduled || destroyed) return;
    scheduled = true;
    queueMicrotask(flush);
  }

  invalidate();

  return {
    root,
    container,
    invalidate,
    settled() {
      return new Promise<void>((resolve) => {
        setTimeout(() => {
          if (!scheduled) resolve();
          else waiters.push(resolve);
        }, 0);
      });
    },
    destroy() {
      destroyed = true;
      render(null, container);
      container.remove();
    },
  };
}

/** Focus the last element carrying `data-focus="<target>"` inside a surface. */
export function focusIn(container: HTMLElement, target: string): void {
  const all = container.querySelectorAll<HTMLElement>(`[data-focus="${target}"]`);
  const el = all.length > 0 ? all[all.length - 1]! : null;
  el?.focus({ preventScroll: false });
}
