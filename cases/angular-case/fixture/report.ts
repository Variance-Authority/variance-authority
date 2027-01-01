import { OverlayModule } from '@angular/cdk/overlay';
import { Component, ViewEncapsulation } from '@angular/core';
import { ReportChart } from './report-chart';

/** Its block opens on a timer longer than any test waits, so it is always read while loading. */
@Component({
  selector: 'app-root',
  imports: [ReportChart],
  template: `@defer (on timer(3600s)) { <app-chart /> } @placeholder { <p>Loading</p> }`,
})
export class LoadingReport {}

/** Its block has nothing around it in the overlay, so only the block's own anchor says where it stands. */
@Component({
  selector: 'app-root',
  imports: [OverlayModule, ReportChart],
  template: `
    <button cdkOverlayOrigin #origin="cdkOverlayOrigin">Report</button>
    <ng-template cdkConnectedOverlay [cdkConnectedOverlayOrigin]="origin" [cdkConnectedOverlayOpen]="true">
      @defer (on timer(3600s)) { <app-chart /> } @placeholder { <p>Loading</p> }
    </ng-template>
  `,
})
export class OverlayReport {}

@Component({
  selector: 'app-panel',
  imports: [ReportChart],
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `@defer (on timer(3600s)) { <app-chart /> } @placeholder { <p>Loading</p> }`,
})
export class ShadowPanel {}

@Component({ selector: 'app-root', imports: [ShadowPanel], template: `<app-panel />` })
export class ShadowReport {}

@Component({
  selector: 'app-root',
  imports: [ReportChart],
  template: `@defer (on immediate) { <app-chart /> } @placeholder { <p>Loading</p> }`,
})
export class LoadedReport {}

/** What a visitor sees until they act, which is a finished page. */
@Component({
  selector: 'app-root',
  imports: [ReportChart],
  template: `@defer (on interaction) { <app-chart /> } @placeholder { <button>Show</button> }`,
})
export class IdleReport {}

/** Opens at once by any clock that moves, and never by one that is held still. */
@Component({
  selector: 'app-root',
  imports: [ReportChart],
  template: `@defer (on timer(20ms)) { <app-chart /> } @placeholder { <p>Loading</p> }`,
})
export class TimedReport {}
