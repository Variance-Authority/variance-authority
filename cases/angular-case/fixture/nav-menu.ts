import { Overlay, OverlayModule } from '@angular/cdk/overlay';
import { ComponentPortal, TemplatePortal } from '@angular/cdk/portal';
import {
  afterNextRender,
  Component,
  inject,
  input,
  signal,
  viewChild,
  ViewContainerRef,
  type TemplateRef,
} from '@angular/core';
import { SavedToast, SideDrawer } from './moved';

@Component({ selector: 'app-hint', template: `<i>{{ kind() }}</i>` })
export class MenuHint {
  readonly kind = input.required<string>();
}

/** A dialog no component opened, which opens a hint of its own. */
@Component({ selector: 'app-help', template: `<b>opened-by-a-service</b>` })
export class HelpDialog {
  constructor() {
    const overlay = inject(Overlay);
    const container = inject(ViewContainerRef);
    afterNextRender(() => {
      overlay.create().attach(new ComponentPortal(MenuHint, container)).setInput('kind', 'opened-from-the-dialog');
    });
  }
}

/** Opens one overlay in each of the ways the CDK has to place content at the end of the document. */
@Component({
  selector: 'app-menu',
  imports: [OverlayModule, SavedToast, SideDrawer],
  template: `
    <button cdkOverlayOrigin #origin="cdkOverlayOrigin">Menu</button>
    <ng-template cdkConnectedOverlay [cdkConnectedOverlayOrigin]="origin" [cdkConnectedOverlayOpen]="open()">
      <ul><li>Lamps</li></ul>
    </ng-template>
    <ng-template #panel><div>Offers</div></ng-template>
    <app-drawer />
    <app-toast />
  `,
})
export class NavMenu {
  protected readonly open = signal(false);
  private readonly panel = viewChild.required<TemplateRef<unknown>>('panel');
  private readonly overlay = inject(Overlay);
  private readonly container = inject(ViewContainerRef);

  constructor() {
    afterNextRender(() => {
      this.open.set(true);
      this.overlay.create().attach(new TemplatePortal(this.panel(), this.container));
      this.overlay.create().attach(new ComponentPortal(MenuHint, this.container)).setInput('kind', 'opened-from-the-menu');
      this.overlay.create().attach(new ComponentPortal(HelpDialog));
    });
  }
}
