import { afterNextRender, Component, ElementRef, inject, viewChild } from '@angular/core';

/** Moves part of its own template to the end of the document. */
@Component({ selector: 'app-drawer', template: `<aside #panel>moved-by-the-drawer</aside>` })
export class SideDrawer {
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  constructor() {
    afterNextRender(() => document.body.append(this.panel().nativeElement));
  }
}

/** Moves the element it is attached to, and everything in it, to the end of the document. */
@Component({ selector: 'app-toast', template: `<b>moved-with-the-toast</b>` })
export class SavedToast {
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => document.body.append(host.nativeElement));
  }
}
