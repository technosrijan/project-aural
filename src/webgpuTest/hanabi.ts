/** The game's modules build the map named in the address, so it is written there before any of them loads. */
const u = new URL(location.href);
if (u.searchParams.get('map') !== 'hanabi') { u.searchParams.set('map', 'hanabi'); history.replaceState(null, '', u); }
void import('./trial');
export {};
