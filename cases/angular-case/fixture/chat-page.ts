import { Overlay } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { afterNextRender, Component, inject } from '@angular/core';
import { ReportChart } from './report-chart';

/** A dialog no component opened, with a block that is always read while loading. */
@Component({
  selector: 'app-chat-dialog',
  imports: [ReportChart],
  template: `@defer (on timer(3600s)) { <app-chart /> } @placeholder { <p>Connecting</p> }`,
})
export class ChatDialog {}

/** A second application, started beside the shop on the same page. */
@Component({ selector: 'app-chat', template: `<p>Chat</p>` })
export class ChatPage {
  constructor() {
    const overlay = inject(Overlay);
    afterNextRender(() => overlay.create().attach(new ComponentPortal(ChatDialog)));
  }
}
