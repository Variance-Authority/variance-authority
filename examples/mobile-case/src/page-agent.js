import { acquireDocument, attributeProvenance, collect } from '@variance-authority/dom';
import { AGENT_GLOBAL } from '@variance-authority/playwright/agent';

const provenanceOf = attributeProvenance();

/**
 * Read the checkout twice, as the shipped collectors' agents do: the document
 * the renderer repaints, and the snapshot the comparison names changes from.
 */
function acquire({ subject, viewport, engine, fonts }) {
  const root = document.querySelector('main');
  const shared = { subject, viewport, fonts, assets: {} };
  const acquired = { ...acquireDocument(root, shared), baseUrl: document.baseURI };
  // The page renders nothing through a portal, so there is none to resolve.
  const capture = collect(root, { ...shared, engine, provenanceOf, portalsOf: () => [] });
  return JSON.stringify({ document: acquired, capture });
}

window[AGENT_GLOBAL] = { acquire, version: 'mobile-case@1' };
