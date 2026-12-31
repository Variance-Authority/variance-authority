import { Component, input } from '@angular/core';

@Component({
  selector: 'app-card',
  template: `<h2>{{ title() }}</h2><ng-content />`,
})
export class ProductCard {
  readonly title = input.required<string>();
}
