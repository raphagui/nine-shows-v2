export const key = n => `e7100000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const workspace = { nine: key(11), external: key(12), empty: key(13), outside: key(14) };
export const artist = { nine: key(41), external: key(42), outside: key(43), nineSecond: key(44) };
export const client = { seller: key(51), second: key(52), external: key(53), outside: key(54) };
export const venue = { common: key(61), outside: key(62) };
export const deal = { confirmed: key(81), packageOpen: key(82), external: key(83) };
export const show = {
  confirmed: key(91),
  packageA: key(92),
  packageB: key(93),
  external: key(94),
};
export const evidence = { confirmedSignal: key(95) };
export const unavailability = { nineArtist: key(96) };
export const contractTemplate = {
  comercial: key(301),
  privado: key(302),
  formatura: key(303),
  festival: key(304),
  corporativo: key(305),
  casamento: key(306),
};
