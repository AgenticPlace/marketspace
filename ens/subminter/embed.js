// The iframe page. ?label= fills the name in. What happens is told to the page that holds the frame:
//   { source: 'ens-subminter', type: 'ens-checked' | 'ens-minted' | 'ens-recorded', detail }
// Those are public chain facts. Nothing is accepted from the parent page, so it cannot steer a payment.
import { defineEnsSubminter } from './ens-subminter.js';

const el = document.querySelector('ens-subminter');
const label = new URLSearchParams(location.search).get('label');
if (label) el.setAttribute('label', label.slice(0, 80));
for (const type of ['ens-checked', 'ens-minted', 'ens-recorded']) {
  el.addEventListener(type, (e) => { if (parent !== window) parent.postMessage({ source: 'ens-subminter', type, detail: e.detail }, '*'); });
}
defineEnsSubminter();
