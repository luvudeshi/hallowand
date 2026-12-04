// The Workshop's one entry. With ?frame=phone this page is the preview phone inside the
// Workshop; otherwise it is the Workshop itself. Each part loads only its own code and styles.
// Spec: .kiro/specs/kit-workshop/design.md ("Architecture").

const root = document.getElementById('app');
if (root === null) {
  console.warn('[planchette] the workshop page has no #app element');
} else if (new URLSearchParams(window.location.search).get('frame') === 'phone') {
  void import('./frame').then((m) => m.startFrame(root));
} else {
  void import('./page').then((m) => m.startPage(root));
}
