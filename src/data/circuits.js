// Circuit metadata. Elevation is [metres along lap, height] and is hand-authored from public profiles.
// s values are in the raw data frame; `line` shifts the start/finish line to where it belongs.
export const CIRCUITS = [
  {
    id: 'spa', name: 'Spa-Francorchamps', country: 'Belgium', flag: 'BEL', gp: 'Belgian Grand Prix', line: 120, laps: 44, real: '1:44.7 race lap record',
    blurb: 'Seven kilometres through the Ardennes. Flat through Raidillon if you are brave, in hills where rain is never far away.',
    elev: [[0, 47], [405, 52], [700, 37], [980, 18.5], [1064, 15.5], [1100, 18], [1200, 34.5], [1300, 47], [1700, 63], [2300, 91], [2430, 96], [2680, 95], [3008, 80], [3308, 65], [3887, 37], [4200, 23], [4552, 14], [4957, 4], [5216, 0], [5700, 8], [6211, 25], [6600, 37], [6800, 42]],
    env: 'forest', hills: 46, hillScale: 620, sun: { az: 184, el: 40 }, wind: 3, windDir: 240,
    runoff: 'mixed', kerb: ['#d0101c', '#f3f3f0'], tarmac: 1.0, night: false, temp: 21, straightWall: 9, cornerWall: 34,
    corners: [['La Source', 405], ['Eau Rouge', 1064], ['Raidillon', 1160], ['Les Combes', 2428], ['Malmedy', 2678], ['Bruxelles', 3008], ['Pouhon', 3930], ['Fagnes', 4552], ['Stavelot', 4957], ['Paul Frère', 5216], ['Blanchimont', 5961], ['Bus Stop', 6751]],
  },
  {
    id: 'monza', name: 'Monza', country: 'Italy', flag: 'ITA', gp: 'Italian Grand Prix', line: 90, laps: 53, real: '1:20.9 race lap record',
    blurb: 'The temple of speed. Long straights through the royal park, late braking and tiny wings.',
    elev: [[0, 4], [900, 4], [1500, 6], [2200, 8], [2600, 10], [2900, 8], [3400, -1], [3950, 3], [4500, 3], [5141, 2]],
    env: 'park', hills: 10, hillScale: 700, sun: { az: 224, el: 34 }, wind: 2, windDir: 90,
    runoff: 'gravel', kerb: ['#c8101a', '#f4f2ea'], tarmac: .96, night: false, temp: 28, straightWall: 8, cornerWall: 36,
    corners: [['Variante del Rettifilo', 934], ['Biassono', 1353], ['Variante della Roggia', 2148], ['Lesmo 1', 2597], ['Lesmo 2', 2882], ['Variante Ascari', 3990], ['Parabolica', 5141]],
  },
  {
    id: 'silverstone', name: 'Silverstone', country: 'Great Britain', flag: 'GBR', gp: 'British Grand Prix', line: 70, laps: 52, real: '1:27.1 race lap record',
    blurb: 'An old airfield with no shelter from the wind. Maggotts and Becketts at 280 km/h is as good as it gets.',
    elev: [[0, 6], [395, 6], [890, 4], [1250, 3], [2000, 1], [2450, 3], [3133, 8], [3700, 10], [4193, 8], [5078, 3], [5512, 4]],
    env: 'airfield', hills: 9, hillScale: 900, sun: { az: 180, el: 44 }, wind: 6.5, windDir: 225,
    runoff: 'tarmac', kerb: ['#1a4fc0', '#f4f4f4'], tarmac: 1.03, night: false, temp: 19, straightWall: 11, cornerWall: 42,
    corners: [['Abbey', 395], ['Farm', 620], ['Village', 890], ['The Loop', 1044], ['Aintree', 1249], ['Brooklands', 1999], ['Luffield', 2184], ['Woodcote', 2500], ['Copse', 3133], ['Maggotts', 3608], ['Becketts', 3800], ['Chapel', 4193], ['Stowe', 5078], ['Vale', 5512], ['Club', 5620]],
  },
  {
    id: 'spielberg', name: 'Spielberg', country: 'Austria', flag: 'AUT', gp: 'Austrian Grand Prix', line: 40, laps: 71, real: '1:05.6 race lap record',
    blurb: 'Ten corners in the Styrian Alps. Three uphill braking zones, three real chances to pass, and it can snow.',
    elev: [[0, 10], [450, 23], [1064, 42], [1394, 63], [1600, 64], [1800, 58], [2208, 41], [2538, 33], [2737, 27], [3092, 16], [3217, 12], [3500, 6], [3786, 2], [3986, 1], [4150, 5]],
    env: 'alpine', hills: 95, hillScale: 760, sun: { az: 114, el: 42 }, wind: 3, windDir: 300,
    runoff: 'mixed', kerb: ['#c9151e', '#f5f5f5'], tarmac: 1.0, night: false, temp: 17, straightWall: 9, cornerWall: 32,
    corners: [['Niki Lauda Kurve', 450], ['Remus', 1394], ['Schlossgold', 2208], ['Rauch', 2737], ['Würth', 3092], ['Rindt', 3786], ['Turn 10', 3986]],
  },
  {
    id: 'sakhir', name: 'Sakhir', country: 'Bahrain', flag: 'BHR', gp: 'Bahrain Grand Prix', line: 40, laps: 57, real: '1:31.4 race lap record',
    blurb: 'A floodlit race in the desert. Heavy braking, abrasive asphalt, and sand blowing over the racing line.',
    elev: [[0, 1], [740, 0], [1100, 5], [1529, 11], [1879, 7], [2283, 1], [2732, 3], [3447, 12], [3757, 14], [4141, 10], [4931, 1]],
    env: 'desert', hills: 15, hillScale: 520, sun: { az: 285, el: 62 }, wind: 5, windDir: 330,
    runoff: 'tarmac', kerb: ['#c41420', '#f4f2ee'], tarmac: 1.0, night: true, temp: 27, straightWall: 11, cornerWall: 40,
    corners: [['Turn 1', 740], ['Turn 4', 1529], ['Turn 5', 1804], ['Turn 8', 2283], ['Turn 10', 2732], ['Turn 11', 3447], ['Turn 13', 4120], ['Turn 14', 4931]],
  },
];
