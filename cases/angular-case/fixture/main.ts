// The published Angular libraries are compiled for a linker. Without one, the compiler links them in the page.
import '@angular/compiler';
import { bootstrapApplication } from '@angular/platform-browser';
import { IdleReport, LoadedReport, LoadingReport, OverlayReport, ShadowReport, TimedReport } from './report';
import { ShopPage } from './shop-page';

const pages = {
  '/shop': ShopPage,
  '/loading': LoadingReport,
  '/loading-in-an-overlay': OverlayReport,
  '/loading-in-a-shadow-root': ShadowReport,
  '/loaded': LoadedReport,
  '/timed': TimedReport,
  '/waiting-for-a-click': IdleReport,
};

const page = pages[location.pathname as keyof typeof pages];
void bootstrapApplication(page);
