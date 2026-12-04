// Where the phone page lives. Pure: no DOM.
// Spec: .kiro/specs/kit-screen/ (note on the hosted module) and .kiro/specs/kit-workshop/ (requirement 9).

/**
 * The origin the QR code points at.
 *
 * Most pages load the kit from their own site, so the phone page is on the page's origin.
 * A page on another site, or a file opened from disk, can load the kit from the hosted
 * module. Then the phone page is on the site the module came from.
 *
 * `pageOrigin` is `window.location.origin` ("null" for a file:// page).
 * `moduleUrl` is the kit's own `import.meta.url`.
 */
export function pairOrigin(pageOrigin: string, moduleUrl: string): string {
  let module: URL;
  try {
    module = new URL(moduleUrl);
  } catch {
    return pageOrigin;
  }
  if (module.protocol !== 'http:' && module.protocol !== 'https:') return pageOrigin;
  return module.origin === pageOrigin ? pageOrigin : module.origin;
}
