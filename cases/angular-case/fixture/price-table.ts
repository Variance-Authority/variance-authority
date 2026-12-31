import { NgTemplateOutlet } from '@angular/common';
import { Component, input, type TemplateRef } from '@angular/core';

@Component({
  selector: 'app-prices',
  imports: [NgTemplateOutlet],
  template: `<div><ng-container [ngTemplateOutlet]="row()" /></div>`,
})
export class PriceTable {
  readonly row = input.required<TemplateRef<unknown>>();
}
