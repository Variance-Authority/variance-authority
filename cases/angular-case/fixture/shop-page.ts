import { Component } from '@angular/core';
import { NavMenu } from './nav-menu';
import { PriceTable } from './price-table';
import { ProductCard } from './product-card';

/** Writes the content of a card and the row of a table, and renders neither itself. */
@Component({
  selector: 'app-root',
  imports: [NavMenu, PriceTable, ProductCard],
  template: `
    <nav id="navigation"><app-menu /></nav>
    <main id="products">
      <app-card [title]="'Lamp'"><em>In stock</em></app-card>
      <ng-template #row><span>10 EUR</span></ng-template>
      <app-prices [row]="row" />
    </main>
  `,
})
export class ShopPage {}
