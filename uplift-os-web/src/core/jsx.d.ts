/**
 * JSX typing for the local vdom. Intrinsic elements accept any attribute: views write real HTML
 * attribute names (`class`, `for`, `aria-label`, `tabindex`) plus `on*` handlers, `key` and `ref`.
 */
import type { Child } from './vdom.ts';

declare global {
  namespace JSX {
    type Element = Child;
    interface ElementChildrenAttribute {
      children: {};
    }
    interface IntrinsicAttributes {
      key?: string | number | null;
    }
    interface IntrinsicElements {
      [tag: string]: Record<string, unknown> & {
        key?: string | number | null;
        ref?: (el: any) => void;
        children?: Child;
      };
    }
  }
}

export {};
