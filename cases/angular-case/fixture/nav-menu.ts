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

@Component({ selector: 'app-hint', template: `<i>{{ kind() }}</i>` })
export class MenuHint {
  readonly kind = input.required<string>();
}

/** Opens one overlay in each of the ways the CDK has to place content at the end of the document. */
@Component({
  selector: 'app-menu',
  imports: [OverlayModule],
  template: `
    <button cdkOverlayOrigin #origin="cdkOverlayOrigin">Menu</button>
    <ng-template cdkConnectedOverlay [cdkConnectedOverlayOrigin]="origin" [cdkConnectedOverlayOpen]="open()">
      <ul><li>Lamps</li></ul>
    </ng-template>
    <ng-template #panel><div>Offers</div></ng-template>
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
      this.hint('opened-from-the-menu', this.container);
      this.hint('opened-by-a-service');
    });
  }

  private hint(kind: string, container?: ViewContainerRef): void {
    this.overlay.create().attach(new ComponentPortal(MenuHint, container)).setInput('kind', kind);
  }
}
