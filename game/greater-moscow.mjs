// Compressed map of Moscow: the MKAD encircles the existing central districts.
// The exits and landmarks follow their approximate compass positions in the city.
export const suburbanNodes = {
  mkadNorth: [-90, 1530], mkadNortheast: [-740, 1443], mkadYaroslavl: [-1230, 1195],
  mkadEast: [-1595, 794], mkadShosse: [-1680, 138], mkadSoutheast: [-1610, -560],
  mkadSouthEastBank: [-1582, -1150], mkadSouthWestBank: [-1065, -1355], mkadSouth: [-312, -1535],
  mkadSouthwest: [485, -1464], mkadLeninsky: [1100, -1215], mkadWest: [1510, -690],
  mkadKuntsevo: [1730, -42], mkadNorthwest: [1740, 815], mkadRightBank: [1561, 1380],
  mkadLeftBank: [940, 1530], northernPark: [235, 900], ostankino: [-365, 944],
  sokolniki: [-837, 800], izmailovo: [-1027, 365], easternParks: [-1118, -202],
  kuzmin: [-1030, -650], nagatino: [-470, -952], tsaritsyno: [-52, -1010],
  bitsevPark: [536, -984], university: [875, -662], matveev: [1034, -258],
  fily: [1060, 306], strogin: [1342, 867], tushino: [845, 1088],
  riverTownWest: [-420, -1140], riverTownEast: [-1180, -1245],
};

const mkad = [
  ['mkad-north-northeast', 'mkadNorth', 'mkadNortheast', 9.1, [[-315, 1545], [-562, 1496]]],
  ['mkad-northeast-yaroslavl', 'mkadNortheast', 'mkadYaroslavl', 9.1, [[-1003, 1360]]],
  ['mkad-yaroslavl-east', 'mkadYaroslavl', 'mkadEast', 9.1, [[-1432, 1030], [-1509, 912]]],
  ['mkad-east-shosse', 'mkadEast', 'mkadShosse', 9.1, [[-1659, 583], [-1696, 363]]],
  ['mkad-east-southeast', 'mkadShosse', 'mkadSoutheast', 9.1, [[-1730, -119], [-1695, -341]]],
  ['mkad-southeast-bank', 'mkadSoutheast', 'mkadSouthEastBank', 9.1, [[-1644, -779], [-1619, -1010]]],
  ['mkad-south-bridge', 'mkadSouthEastBank', 'mkadSouthWestBank', 9.1, []],
  ['mkad-south', 'mkadSouthWestBank', 'mkadSouth', 9.1, [[-847, -1452], [-601, -1510]]],
  ['mkad-southwest', 'mkadSouth', 'mkadSouthwest', 9.1, [[-33, -1554], [264, -1521]]],
  ['mkad-leninsky', 'mkadSouthwest', 'mkadLeninsky', 9.1, [[728, -1402], [930, -1321]]],
  ['mkad-west-south', 'mkadLeninsky', 'mkadWest', 9.1, [[1296, -1074], [1449, -883]]],
  ['mkad-kuntsevo', 'mkadWest', 'mkadKuntsevo', 9.1, [[1602, -489], [1679, -283]]],
  ['mkad-west-north', 'mkadKuntsevo', 'mkadNorthwest', 9.1, [[1745, 236], [1760, 558]]],
  ['mkad-northwest-bank', 'mkadNorthwest', 'mkadRightBank', 9.1, [[1709, 1045], [1652, 1220]]],
  ['mkad-north-bridge', 'mkadRightBank', 'mkadLeftBank', 9.1, []],
  ['mkad-northwest', 'mkadLeftBank', 'mkadNorth', 9.1, [[686, 1559], [375, 1598], [122, 1571]]],
];

export const suburbanStreets = [
  ...mkad,
  ['altufevskoe', 'outerNorthwest', 'ostankino', 7.3, [[-416, 691], [-402, 818]]],
  ['altufevskoe-upper', 'ostankino', 'mkadNortheast', 7.3, [[-427, 1131], [-565, 1267]]],
  ['dmitrovskoe', 'outerNorth', 'northernPark', 7.3, [[-31, 688], [86, 808]]],
  ['dmitrovskoe-upper', 'northernPark', 'mkadNorth', 7.3, [[192, 1060], [47, 1277]]],
  ['vaskino', 'ostankino', 'northernPark', 6.1, [[-156, 963], [47, 957]]],
  ['sokolniki', 'outerWestNorth', 'sokolniki', 7.3, [[-650, 474], [-758, 634]]],
  ['yaroslavskoe', 'sokolniki', 'mkadYaroslavl', 7.3, [[-1017, 983], [-1101, 1105]]],
  ['sokolniki-north', 'sokolniki', 'ostankino', 6.2, [[-654, 871], [-518, 921]]],
  ['shchelkovskoe', 'outerWest', 'izmailovo', 7.3, [[-754, 115], [-891, 239]]],
  ['shchelkovskoe-upper', 'izmailovo', 'mkadEast', 7.3, [[-1192, 511], [-1382, 681]]],
  ['izmailovsky-boulevard', 'izmailovo', 'sokolniki', 5.6, [[-1049, 517], [-944, 694]]],
  ['entuziastov', 'outerWestSouth', 'easternParks', 7.3, [[-786, -188], [-963, -197]]],
  ['entuziastov-upper', 'easternParks', 'mkadShosse', 7.3, [[-1290, -185], [-1509, -26]]],
  ['perovo', 'easternParks', 'izmailovo', 5.8, [[-1111, 14], [-1076, 191]]],
  ['ryazansky', 'outerSouthwest', 'kuzmin', 7.3, [[-731, -453], [-885, -547]]],
  ['ryazansky-upper', 'kuzmin', 'mkadSoutheast', 7.3, [[-1231, -690], [-1430, -634]]],
  ['volgogradsky', 'kuzmin', 'easternParks', 6.5, [[-1086, -510], [-1112, -375]]],
  ['kashirskoe', 'outerSouth', 'nagatino', 7.3, [[-396, -699], [-503, -842]]],
  ['danilovsky-bridge', 'nagatino', 'kuzmin', 7.3, []],
  ['brateevo', 'kuzmin', 'mkadSouthEastBank', 7.3, [[-1252, -795], [-1455, -1036]]],
  ['varshavskoe', 'outerSouthBank', 'tsaritsyno', 7.3, [[51, -703], [-3, -853]]],
  ['varshavskoe-upper', 'tsaritsyno', 'mkadSouth', 7.3, [[-143, -1172], [-248, -1423]]],
  ['tsaritsynsky', 'nagatino', 'tsaritsyno', 6.2, [[-414, -979], [-247, -1002]]],
  ['nagatino', 'nagatino', 'riverTownWest', 5.4, [[-541, -1054]]],
  ['kolomensky-bridge', 'riverTownWest', 'riverTownEast', 7.3, []],
  ['brateevo-bank', 'riverTownEast', 'mkadSouthWestBank', 6.2, [[-1004, -1307]]],
  ['sevastopolsky', 'outerSoutheastBank', 'bitsevPark', 7.3, [[326, -729], [430, -899]]],
  ['butovo', 'bitsevPark', 'mkadSouthwest', 7.3, [[536, -1151], [497, -1320]]],
  ['chertanovo', 'bitsevPark', 'tsaritsyno', 6.2, [[310, -1044], [121, -1058]]],
  ['leninsky', 'outerSoutheast', 'university', 7.3, [[658, -469], [795, -564]]],
  ['leninsky-upper', 'university', 'mkadLeninsky', 7.3, [[959, -879], [1036, -1093]]],
  ['profsoyuznaya', 'university', 'bitsevPark', 6.7, [[759, -790], [612, -898]]],
  ['michurinsky', 'outerEastSouth', 'matveev', 7.3, [[784, -211], [939, -231]]],
  ['michurinsky-upper', 'matveev', 'mkadWest', 7.3, [[1196, -374], [1386, -524]]],
  ['ramenki', 'matveev', 'university', 5.7, [[1029, -442], [970, -566]]],
  ['kutuzovsky', 'outerEast', 'fily', 7.3, [[798, 70], [926, 193]]],
  ['kutuzovsky-upper', 'fily', 'mkadKuntsevo', 7.3, [[1249, 247], [1505, 99]]],
  ['mozhaisky', 'fily', 'matveev', 6.1, [[1159, 126], [1151, -102]]],
  ['zhivopisny', 'outerEastNorth', 'strogin', 7.3, [[852, 399], [1115, 665]]],
  ['strogino', 'strogin', 'mkadNorthwest', 7.3, [[1515, 826]]],
  ['krylatsky', 'strogin', 'fily', 6.7, [[1226, 669], [1146, 511]]],
  ['volokolamsky', 'outerNortheastBank', 'tushino', 7.3, [[516, 721], [668, 947]]],
  ['volokolamsky-upper', 'tushino', 'mkadLeftBank', 7.3, [[871, 1268], [899, 1412]]],
  ['tushinsky-bridge', 'tushino', 'strogin', 7.3, []],
  ['leningradskoe', 'northernPark', 'tushino', 7.3, [[432, 935], [647, 1014]]],
];

export const suburbanLoops = [
  mkad.map(([id]) => id),
  ['altufevskoe', 'sokolniki-north', 'sokolniki', 'belt-west-upper'],
  ['shchelkovskoe', 'perovo', 'entuziastov', 'belt-west-lower'],
  ['ryazansky', 'danilovsky-bridge', 'kashirskoe', 'belt-southwest'],
  ['leninsky', 'profsoyuznaya', 'sevastopolsky', 'belt-southeast'],
  ['kutuzovsky', 'mozhaisky', 'michurinsky', 'belt-east'],
  ['strogino', 'mkad-northwest-bank', 'mkad-north-bridge', 'volokolamsky-upper', 'tushinsky-bridge'],
];

const infill = [
  ['campus-north-link', 'campus', 'innerNorth', 5.8, []],
  ['terminal-exchange', 'terminal', 'exchange', 5.7, []],
  ['east-south-crossway', 'innerEast', 'southBridgeEast', 6.1, []],
  ['park-tech-link', 'techPark', 'eastPark', 5.6, []],
  ['north-bank-local', 'outerNorthBank', 'northernPark', 6.4, []],
];

function beyondRing([id, title], ends, rows, ringSection) {
  const node = (row, column) => `${id}-${row + 1}-${column + 1}`;
  const cross = (row, column) => `${id}-cross-${row + 1}-${column + 1}`;
  const local = (row, column) => `${id}-local-${row + 1}-${column + 1}`;
  const nodes = Object.fromEntries(rows.flatMap((points, row) => points.map((point, column) => [node(row, column), point])));
  const access = ends.map((end, i) => [`${id}-access-${i + 1}`, end, node(0, i * 2), 7.3, []]);
  const streets = [...access,
    ...rows.flatMap((_, row) => [0, 1].map((column) => [cross(row, column), node(row, column), node(row, column + 1), row === 1 ? 7.3 : 6.1, []])),
    ...[0, 1].flatMap((row) => [0, 1, 2].map((column) => [local(row, column), node(row, column), node(row + 1, column), column === 1 ? 5.5 : 6.2, []])),
  ];
  const loops = [
    [access[0][0], cross(0, 0), cross(0, 1), access[1][0], ringSection],
    ...[0, 1].map((row) => [cross(row, 0), cross(row, 1), local(row, 2), cross(row + 1, 1), cross(row + 1, 0), local(row, 0)]),
    [local(0, 1), cross(1, 1), local(0, 2), cross(0, 1)],
    [local(1, 1), cross(2, 0), local(1, 0), cross(1, 0)],
  ];
  const [x, z] = rows[1][1].map((coordinate, i) => (coordinate + rows[2][2][i]) / 2);
  const [labelX, labelZ] = rows[1][1];
  return { nodes, streets, loops, label: { id, title, x: labelX, z: labelZ }, park: { x, z, width: 52, depth: 44, yaw: 0.18, type: 'park' } };
}

const outerDistricts = [
  beyondRing(['novokosino', 'Новокосино'], ['mkadShosse', 'mkadEast'], [
    [[-1975, 135], [-2085, 418], [-1880, 815]],
    [[-2235, 95], [-2290, 411], [-2160, 755]],
    [[-2440, 57], [-2485, 382], [-2370, 728]],
  ], 'mkad-east-shosse'),
  beyondRing(['severny', 'Северный'], ['mkadNorth', 'mkadNortheast'], [
    [[-54, 1825], [-406, 1828], [-826, 1737]],
    [[-21, 2070], [-475, 2065], [-929, 1976]],
    [[-115, 2300], [-510, 2255], [-961, 2180]],
  ], 'mkad-north-northeast'),
  beyondRing(['kuncevo', 'Кунцево'], ['mkadKuntsevo', 'mkadNorthwest'], [
    [[2030, -62], [2100, 360], [1980, 805]],
    [[2268, -8], [2324, 385], [2190, 742]],
    [[2480, 18], [2515, 374], [2435, 710]],
  ], 'mkad-west-north'),
  beyondRing(['south-butovo', 'Южное Бутово'], ['mkadSouth', 'mkadSouthwest'], [
    [[-351, -1790], [53, -1807], [497, -1718]],
    [[-398, -2005], [12, -1977], [465, -1945]],
    [[-332, -2240], [73, -2280], [476, -2167]],
  ], 'mkad-southwest'),
];

export const metropolitanNodes = Object.assign({}, ...outerDistricts.map(({ nodes }) => nodes));
export const metropolitanStreets = [...infill, ...outerDistricts.flatMap(({ streets }) => streets)];
export const metropolitanParks = outerDistricts.map(({ park }) => park);
export const metropolitanLabels = outerDistricts.map(({ label }) => label);
export const metropolitanLoops = [
  ['campus-north-link', 'university-radial', 'campus-drive'],
  ['terminal-exchange', 'reservoir-drive', 'orchard-road'],
  ['east-south-crossway', 'east-south-radial', 'garden-east-south'],
  ['park-tech-link', 'east-park-drive', 'belt-east-south', 'eastern-commercial-outer'],
  ['north-bank-local', 'dmitrovskoe', 'belt-north'],
  ...outerDistricts.flatMap(({ loops }) => loops),
];

export const landmarkParcels = [
  { id: 'kremlin', title: 'Кремль и Красная площадь', x: 52, z: -28, width: 34, depth: 28, yaw: -0.14 },
  { id: 'city', title: 'Москва-Сити', x: 307, z: 76, width: 46, depth: 46, yaw: -0.1 },
  { id: 'gorky', title: 'Парк Горького', x: 100, z: -219, width: 47, depth: 54, yaw: 0.16 },
  { id: 'luzhniki', title: 'Лужники', x: 43, z: -449, width: 51, depth: 38, yaw: 0.45 },
  { id: 'ostankino', title: 'Останкинская башня', x: -430, z: 1000, width: 25, depth: 24, yaw: 0 },
  { id: 'vdnh', title: 'ВДНХ', x: -550, z: 1060, width: 62, depth: 48, yaw: -0.25 },
  { id: 'sokolniki', title: 'Сокольники', x: -830, z: 895, width: 56, depth: 50, yaw: 0.2 },
  { id: 'tsaritsyno', title: 'Царицыно', x: -132, z: -1096, width: 43, depth: 35, yaw: 0 },
  { id: 'poklonnaya', title: 'Поклонная гора', x: 930, z: 53, width: 57, depth: 58, yaw: 0.15 },
];
