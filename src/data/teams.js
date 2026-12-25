// Fictional teams and drivers. p primary, s secondary, a accent, t text on primary
export const TEAMS = [
  { id: 'vel', name: 'Scuderia Velarossa', short: 'Velarossa', p: '#c4061a', s: '#f4f1ea', a: '#111114', t: '#ffffff', style: 'sweep', sponsor: 'VOLTARE', sub: 'NORDWAVE', pace: .985, gloss: .28 },
  { id: 'arg', name: 'Argentum Grand Prix', short: 'Argentum', p: '#b9c0c4', s: '#101418', a: '#00b7a8', t: '#0c1114', style: 'fade', sponsor: 'HELIOS', sub: 'KITE CLOUD', pace: .99, gloss: .22 },
  { id: 'ora', name: 'Orakei Racing', short: 'Orakei', p: '#ff7400', s: '#17191d', a: '#4fc3ff', t: '#141416', style: 'split', sponsor: 'TANGELO', sub: 'APERTURE', pace: 1, gloss: .3 },
  { id: 'tau', name: 'Taurus Nine', short: 'Taurus Nine', p: '#141f4d', s: '#e3202e', a: '#ffc21a', t: '#ffffff', style: 'bull', sponsor: 'STAMPEDE', sub: 'OBERON', pace: .995, gloss: .5 },
  { id: 'bri', name: 'Britannia Motor Racing', short: 'Britannia', p: '#07503f', s: '#0b1512', a: '#c6e93a', t: '#ffffff', style: 'line', sponsor: 'FERNWOOD', sub: 'MERIDIAN', pace: .965, gloss: .3 },
  { id: 'cel', name: 'Écurie Céleste', short: 'Céleste', p: '#1183dd', s: '#ff6fb3', a: '#ffffff', t: '#ffffff', style: 'split', sponsor: 'LUMIÈRE', sub: 'AZURA', pace: .955, gloss: .3 },
  { id: 'gro', name: 'Groveton Engineering', short: 'Groveton', p: '#0f2f8f', s: '#eef3fb', a: '#35d0ff', t: '#ffffff', style: 'fade', sponsor: 'HALCYON', sub: 'QUANTA', pace: .97, gloss: .3 },
  { id: 'fae', name: 'Faenza Corse', short: 'Faenza', p: '#f3f4f6', s: '#2a3fd0', a: '#e52b38', t: '#1b2a8c', style: 'bull', sponsor: 'PARALLEL', sub: 'CORSO', pace: .96, gloss: .3 },
  { id: 'kan', name: 'Kannapolis F1', short: 'Kannapolis', p: '#e9eaec', s: '#17181b', a: '#dd1330', t: '#141518', style: 'sweep', sponsor: 'IRONSIDE', sub: 'MILLTEK', pace: .95, gloss: .3 },
  { id: 'aur', name: 'Auriga Werke', short: 'Auriga', p: '#4a4d52', s: '#0d0e10', a: '#ff3a1f', t: '#ffffff', style: 'line', sponsor: 'RINGLOK', sub: 'VIERTEL', pace: .955, gloss: .4 },
  { id: 'lib', name: 'Liberty Star', short: 'Liberty', p: '#0d0e11', s: '#f0f0f0', a: '#d9b45a', t: '#ffffff', style: 'split', sponsor: 'SUMMIT', sub: 'FIVE POINTS', pace: .94, gloss: .25 },
];
export const DRIVERS = [
  ['Matteo Rinaldi', 'RIN', 16, 'ITA', .985], ['Leo Hartmann', 'HAR', 44, 'GER', .98], ['Callum Reid', 'REI', 63, 'GBR', .985], ['Nico Albrecht', 'ALB', 12, 'AUT', .95],
  ['Jonas Lindqvist', 'LIN', 4, 'SWE', .99], ['Ruben Castellan', 'CAS', 81, 'ESP', .985], ['Mikkel Vestergaard', 'VES', 1, 'DEN', 1], ['Haruto Senda', 'SEN', 22, 'JPN', .955],
  ['Diego Marquina', 'MAR', 14, 'ESP', .975], ['Owen Fairley', 'FAI', 18, 'CAN', .94], ['Étienne Dumarchey', 'DUM', 10, 'FRA', .965], ['Tomás Ferraz', 'FER', 43, 'BRA', .945],
  ['Aleksi Korhonen', 'KOR', 23, 'FIN', .965], ['Kiran Mehta', 'MEH', 55, 'IND', .955], ['Luca Bernasconi', 'BER', 30, 'SUI', .96], ['Finn O\'Rourke', 'ORO', 6, 'IRL', .95],
  ['Tyler Boone', 'BOO', 31, 'USA', .95], ['Sebastián Quiroga', 'QUI', 87, 'ARG', .945], ['Anton Brandl', 'BRA', 27, 'GER', .955], ['Rafael Teixeira', 'TEI', 5, 'POR', .945],
  ['Marcus Okonjo', 'OKO', 77, 'NGR', .94], ['Hugo van Rijn', 'VRI', 11, 'NED', .945],
].map(([name, code, num, nat, skill], i) => ({ name, code, num, nat, skill, team: i >> 1 }));
