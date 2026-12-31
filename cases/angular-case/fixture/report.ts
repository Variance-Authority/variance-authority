import { Component } from '@angular/core';
import { ReportChart } from './report-chart';

/** Its block opens on a timer longer than any test waits, so it is always read while loading. */
@Component({
  selector: 'app-root',
  imports: [ReportChart],
  template: `@defer (on timer(3600s)) { <app-chart /> } @placeholder { <p>Loading</p> }`,
})
export class LoadingReport {}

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
