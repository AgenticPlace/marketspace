// SPDX-License-Identifier: AGPL-3.0-only
/* scalp-ario.js: a picture of a web page, taken by ar.io's capture service.
 * Ported to plain JavaScript on 2026-12-28 from src/lib/turboCaptureClient.ts of the ar.io console
 * (https://github.com/ar-io/ar-io-console, branch develop), which is AGPL-3.0; this file keeps that licence, and its
 * source is this file. The changes: no React store, the service's address is an argument, the picture comes back as a
 * Blob, and its answer is checked. The rest of permascalp is BANKON's own work under Apache-2.0. */
const CAPTURE_TIMEOUT_MS = 90000;
export async function available(service) {
  try { return (await fetch(service + '/health', { signal: AbortSignal.timeout(4000) })).ok; } catch (e) { return false; }
}
export async function captureScreenshot(service, { url, waitFor = 5000, viewportWidth = 1280, viewportHeight = 800, fullPage = true }) {
  const response = await fetch(service + '/screenshot', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, waitFor, viewportWidth, viewportHeight, fullPage }), signal: AbortSignal.timeout(CAPTURE_TIMEOUT_MS),
  });
  if (!response.ok) { const error = await response.json().catch(() => ({})); throw new Error(typeof error.message === 'string' ? error.message.slice(0, 200) : 'The picture could not be taken.'); }
  const r = await response.json(), raw = atob(r.screenshot), bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50) throw new Error('The service did not send a PNG.');
  return { blob: new Blob([bytes], { type: 'image/png' }), finalUrl: String(r.finalUrl || url), title: String(r.title || ''), capturedAt: String(r.capturedAt || new Date().toISOString()), viewport: r.viewport };
}
