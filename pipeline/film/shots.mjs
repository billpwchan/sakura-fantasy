// The film of the year: where each shot begins (z along the river) and how long it runs, in seconds. The boat, the
// light and the camera are the voyage's own. Shots overlap by FADE; `card` is the season card that comes with a shot.
export const FADE = 1.0;
export const FPS = 30;
export const YEAR = [
  { name: 'dawn', z: -196, sec: 19, card: 4.5 },
  { name: 'avenue', z: -318, sec: 13 },
  { name: 'storm', z: -500, sec: 17 },
  { name: 'bridge', z: -664, sec: 10 },
  { name: 'dusk', z: -772, sec: 11 },
  { name: 'lanterns', z: -848, sec: 18, card: 1.5 },
  { name: 'fireflies', z: -1000, sec: 9 },
  { name: 'gorge', z: -1222, sec: 9 },
  { name: 'fall', z: -1345, sec: 9 },
  { name: 'maples', z: -1520, sec: 15, card: 1.5 },
  { name: 'gates', z: -1625, sec: 10 },
  { name: 'snow', z: -1792, sec: 14 },
  { name: 'angler', z: -2032, sec: 14, card: 0.5 },
  { name: 'torii', z: -2150, sec: 10 },
  { name: 'island', z: -2294, sec: 58, slip: 18.2 }, // the slip is drawn when the boat has come to rest; the snow falls on while it waits
];
export const SPRING = { name: 'spring', sec: 60, title: 33 }; // from the moment it is tied
