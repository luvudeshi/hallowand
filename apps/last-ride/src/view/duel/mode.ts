// One player or two, from the page address. Pure. `?players=2` is two; anything else is one.

export function wantsTwoPlayers(search: string): boolean {
  if (typeof search !== 'string') return false;
  return new URLSearchParams(search).get('players') === '2';
}

/** The same page for one player: `players` dropped, every other part of the address kept. */
export function onePlayerHref(pathname: string, search: string): string {
  const params = new URLSearchParams(typeof search === 'string' ? search : '');
  params.delete('players');
  const rest = params.toString();
  return `${pathname}${rest ? `?${rest}` : ''}`;
}
