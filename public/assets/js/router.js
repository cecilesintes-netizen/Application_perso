// Navigation entre les écrans (adresse après le #).
let renderer = null;
let depth = 0;
export function setRenderer(fn) {
  renderer = fn;
}
export function go(hash) {
  if (location.hash === hash) refresh();
  else location.hash = hash;
}
export function refresh() {
  if (renderer) renderer();
}
export function noteNavigation() {
  depth++;
}
/** Retour à l'écran précédent si on vient de l'application, sinon vers `fallback`. */
export function back(fallback = '#/') {
  if (depth > 1) {
    depth -= 2;
    history.back();
  } else go(fallback);
}
