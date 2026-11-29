/**
 * Leave the signed-in area with a full page load. A client-side navigation would keep the previous
 * pages mounted (hidden) with their live queries, which fail once the session is gone and take the
 * next page down with them.
 */
export function leaveTo(path: string) {
  window.location.assign(path);
}
