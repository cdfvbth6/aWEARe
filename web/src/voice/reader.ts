// Screen reader mode (?reader=1): the app's own voice goes quiet and everything it says goes to a polite live
// region, so TalkBack or VoiceOver reads it (WCAG 4.1.3); the earcons stay. Off by default: then the app speaks
// itself and the region stays silent, so nothing is said twice.

export function readerFromUrl(search: string = window.location.search): boolean {
  return new URLSearchParams(search).get('reader') === '1';
}

/** The same page with reader mode switched on or off, keeping the other parameters (the language). */
export function readerHref(on: boolean, search: string = window.location.search): string {
  const params = new URLSearchParams(search);
  if (on) params.set('reader', '1');
  else params.delete('reader');
  const query = params.toString();
  return query ? `?${query}` : '?';
}
