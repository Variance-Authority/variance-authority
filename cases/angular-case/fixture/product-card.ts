import { Component, input } from '@angular/core';

@Component({
  selector: 'app-card',
  template: `<h2>{{ title() }}</h2>@if (edited) {<p>New</p>}<ng-content />`,
})
export class ProductCard {
  readonly title = input.required<string>();
  /** The page after somebody edited this card. */
  protected readonly edited = location.search.includes('edited');
}
