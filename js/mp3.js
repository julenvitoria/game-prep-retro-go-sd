/* MP3 music on a disc: a .cue may name an .mp3 for each track, and a .chd wants its samples.
 * Only what a CD can hold is taken: MPEG-1 Layer III at 44.1 kHz, stereo or mono.
 *
 *   mp3Index(blob)        -> where each of its frames is, and how long the music is:
 *                            {at, skip, samples}; null if it is not one, or not at 44.1 kHz
 *   new Mp3(blob, index)  reads as a file of its samples would (16-bit stereo, little endian,
 *                            whole sectors): .size, .slice(from, to).arrayBuffer()
 *
 * Nothing is kept: any part is decoded when it is asked for, the same whoever asks and
 * wherever it starts, as the workers share a track out among them. (An hour of music is
 * 600 MB of samples.) Only + - * / and constants, so every browser makes the same file.
 *
 * The decoder follows minimp3, https://github.com/lieff/minimp3 (CC0).
 */

const FRAME = 1152, GRANULE = 576, SECTOR_SAMPLES = 588, SECTOR = 2352, RESERVOIR = 511;

// ---------------------------------------------------------------------------- the frames

const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];

// The size of the frame whose header is at b[o], 0 if there is none that a disc can have
function frameSize(b, o) {
  if (b[o] !== 0xff || (b[o + 1] & 0xfe) !== 0xfa) return 0;                 // MPEG-1 Layer III
  const rate = b[o + 2] >> 4;
  if (!rate || rate === 15 || b[o + 2] & 0x0c) return 0;                     // at 44.1 kHz
  return Math.floor(144000 * KBPS[rate] / 44100) + (b[o + 2] >> 1 & 1);
}
const isMono = (b, o) => b[o + 3] >> 6 === 3;
const sideStart = (b, o) => o + (b[o + 1] & 1 ? 4 : 6);                      // (after its CRC)
const dataStart = (b, o) => sideStart(b, o) + (isMono(b, o) ? 17 : 32);

// The first frame may only be a note about the rest, with no music in it: "Xing" or "Info",
// with the samples an encoder such as LAME put before and after the music; or "VBRI".
function note(b, o, size) {
  const word = (p) => String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
  if (word(o + 36) === "VBRI") return { frames: 0, before: 0, after: 0 };
  // (LAME puts it as if there were no CRC)
  const x = [dataStart(b, o), o + (isMono(b, o) ? 21 : 36)].find((p) => word(p) === "Xing" || word(p) === "Info");
  if (!x) return null;
  const flags = b[x + 7];
  let p = x + 8, frames = 0;
  if (flags & 1) { frames = (b[p] << 24 | b[p + 1] << 16 | b[p + 2] << 8 | b[p + 3]) >>> 0; p += 4; }
  p += (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0);
  if (!b[p] || p + 24 > o + size) return { frames, before: 0, after: 0 };
  return { frames, before: b[p + 21] << 4 | b[p + 22] >> 4, after: (b[p + 22] & 15) << 8 | b[p + 23], known: true };
}

export async function mp3Index(blob) {
  const PIECE = 1 << 22, MOST = 1441, end = blob.size, at = [];
  let b = new Uint8Array(0), base = 0, head = null;
  // (b: the file from base on, at least `n` bytes from p if it has them)
  const have = async (p, n) => {
    if (p >= base && p + n <= base + b.length || base + b.length === end && p >= base) return;
    base = p;
    b = new Uint8Array(await blob.slice(p, p + Math.max(n, PIECE)).arrayBuffer());
  };
  let p = 0;
  for (;;) {                                        // tags before the music ("ID3": pictures, the title)
    await have(p, 10);
    const o = p - base;
    if (!(b[o] === 0x49 && b[o + 1] === 0x44 && b[o + 2] === 0x33 && p + 10 < end)) break;
    p += 10 + (b[o + 6] << 21 | b[o + 7] << 14 | b[o + 8] << 7 | b[o + 9]) + (b[o + 5] & 0x10 ? 10 : 0);
  }
  // (is there a frame, and then others, as far as three? At the file's end, fewer)
  const chain = (o) => {
    for (let k = 0; k < 3; k++) {
      const n = frameSize(b, o);
      if (!n || base + o + n > end) return k > 0 && base + o >= end;
      o += n;
    }
    return true;
  };
  for (let lost = true; p + 4 <= end;) {
    await have(p, 4 * MOST);
    const n = frameSize(b, p - base);
    if (!n || (lost && !chain(p - base))) {
      if (!lost || at.length || head) { lost = true; p++; continue; }
      if (p > 1 << 20) return null;                 // (nothing like it in a whole megabyte)
      p++;
      continue;
    }
    if (p + n > end) break;                         // (cut short)
    if (!at.length && !head && (head = note(b, p - base, n))) { p += n; lost = false; continue; }
    at.push(p);
    p += n;
    lost = false;
  }
  if (!at.length) return null;
  // (the decoder itself is 529 samples late)
  const known = head && head.known, whole = at.length * FRAME;
  const skip = known ? head.before + 529 : 0;
  const after = known && (!head.frames || head.frames === at.length) ? head.after : 0;
  const samples = whole - (known ? head.before : 0) - after;
  return samples > 0 ? { at: Uint32Array.from(at), skip, samples } : null;
}

// ---------------------------------------------------------------------------- the tables

const TABS = Int16Array.of(
  0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,785,785,785,785,784,784,784,784,513,513,513,513,
  513,513,513,513,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,-255,1313,1298,1282,785,785,785,
  785,784,784,784,784,769,769,769,769,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,290,288,-255,
  1313,1298,1282,769,769,769,769,529,529,529,529,529,529,529,529,528,528,528,528,528,528,528,528,512,512,512,512,
  512,512,512,512,290,288,-253,-318,-351,-367,785,785,785,785,784,784,784,784,769,769,769,769,256,256,256,256,256,
  256,256,256,256,256,256,256,256,256,256,256,819,818,547,547,275,275,275,275,561,560,515,546,289,274,288,258,-254,
  -287,1329,1299,1314,1312,1057,1057,1042,1042,1026,1026,784,784,784,784,529,529,529,529,529,529,529,529,769,769,
  769,769,768,768,768,768,563,560,306,306,291,259,-252,-413,-477,-542,1298,-575,1041,1041,784,784,784,784,769,769,
  769,769,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,-383,-399,1107,1092,1106,1061,849,849,789,
  789,1104,1091,773,773,1076,1075,341,340,325,309,834,804,577,577,532,532,516,516,832,818,803,816,561,561,531,531,
  515,546,289,289,288,258,-252,-429,-493,-559,1057,1057,1042,1042,529,529,529,529,529,529,529,529,784,784,784,784,
  769,769,769,769,512,512,512,512,512,512,512,512,-382,1077,-415,1106,1061,1104,849,849,789,789,1091,1076,1029,1075,
  834,834,597,581,340,340,339,324,804,833,532,532,832,772,818,803,817,787,816,771,290,290,290,290,288,258,-253,-349,
  -414,-447,-463,1329,1299,-479,1314,1312,1057,1057,1042,1042,1026,1026,785,785,785,785,784,784,784,784,769,769,769,
  769,768,768,768,768,-319,851,821,-335,836,850,805,849,341,340,325,336,533,533,579,579,564,564,773,832,578,548,563,
  516,321,276,306,291,304,259,-251,-572,-733,-830,-863,-879,1041,1041,784,784,784,784,769,769,769,769,256,256,256,
  256,256,256,256,256,256,256,256,256,256,256,256,256,-511,-527,-543,1396,1351,1381,1366,1395,1335,1380,-559,1334,
  1138,1138,1063,1063,1350,1392,1031,1031,1062,1062,1364,1363,1120,1120,1333,1348,881,881,881,881,375,374,359,373,
  343,358,341,325,791,791,1123,1122,-703,1105,1045,-719,865,865,790,790,774,774,1104,1029,338,293,323,308,-799,-815,
  833,788,772,818,803,816,322,292,307,320,561,531,515,546,289,274,288,258,-251,-525,-605,-685,-765,-831,-846,1298,
  1057,1057,1312,1282,785,785,785,785,784,784,784,784,769,769,769,769,512,512,512,512,512,512,512,512,1399,1398,
  1383,1367,1382,1396,1351,-511,1381,1366,1139,1139,1079,1079,1124,1124,1364,1349,1363,1333,882,882,882,882,807,807,
  807,807,1094,1094,1136,1136,373,341,535,535,881,775,867,822,774,-591,324,338,-671,849,550,550,866,864,609,609,293,
  336,534,534,789,835,773,-751,834,804,308,307,833,788,832,772,562,562,547,547,305,275,560,515,290,290,-252,-397,
  -477,-557,-622,-653,-719,-735,-750,1329,1299,1314,1057,1057,1042,1042,1312,1282,1024,1024,785,785,785,785,784,784,
  784,784,769,769,769,769,-383,1127,1141,1111,1126,1140,1095,1110,869,869,883,883,1079,1109,882,882,375,374,807,868,
  838,881,791,-463,867,822,368,263,852,837,836,-543,610,610,550,550,352,336,534,534,865,774,851,821,850,805,593,533,
  579,564,773,832,578,578,548,548,577,577,307,276,306,291,516,560,259,259,-250,-2107,-2507,-2764,-2909,-2974,-3007,
  -3023,1041,1041,1040,1040,769,769,769,769,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,-767,
  -1052,-1213,-1277,-1358,-1405,-1469,-1535,-1550,-1582,-1614,-1647,-1662,-1694,-1726,-1759,-1774,-1807,-1822,-1854,
  -1886,1565,-1919,-1935,-1951,-1967,1731,1730,1580,1717,-1983,1729,1564,-1999,1548,-2015,-2031,1715,1595,-2047,
  1714,-2063,1610,-2079,1609,-2095,1323,1323,1457,1457,1307,1307,1712,1547,1641,1700,1699,1594,1685,1625,1442,1442,
  1322,1322,-780,-973,-910,1279,1278,1277,1262,1276,1261,1275,1215,1260,1229,-959,974,974,989,989,-943,735,478,478,
  495,463,506,414,-1039,1003,958,1017,927,942,987,957,431,476,1272,1167,1228,-1183,1256,-1199,895,895,941,941,1242,
  1227,1212,1135,1014,1014,490,489,503,487,910,1013,985,925,863,894,970,955,1012,847,-1343,831,755,755,984,909,428,
  366,754,559,-1391,752,486,457,924,997,698,698,983,893,740,740,908,877,739,739,667,667,953,938,497,287,271,271,683,
  606,590,712,726,574,302,302,738,736,481,286,526,725,605,711,636,724,696,651,589,681,666,710,364,467,573,695,466,
  466,301,465,379,379,709,604,665,679,316,316,634,633,436,436,464,269,424,394,452,332,438,363,347,408,393,448,331,
  422,362,407,392,421,346,406,391,376,375,359,1441,1306,-2367,1290,-2383,1337,-2399,-2415,1426,1321,-2431,1411,1336,
  -2447,-2463,-2479,1169,1169,1049,1049,1424,1289,1412,1352,1319,-2495,1154,1154,1064,1064,1153,1153,416,390,360,
  404,403,389,344,374,373,343,358,372,327,357,342,311,356,326,1395,1394,1137,1137,1047,1047,1365,1392,1287,1379,
  1334,1364,1349,1378,1318,1363,792,792,792,792,1152,1152,1032,1032,1121,1121,1046,1046,1120,1120,1030,1030,-2895,
  1106,1061,1104,849,849,789,789,1091,1076,1029,1090,1060,1075,833,833,309,324,532,532,832,772,818,803,561,561,531,
  560,515,546,289,274,288,258,-250,-1179,-1579,-1836,-1996,-2124,-2253,-2333,-2413,-2477,-2542,-2574,-2607,-2622,
  -2655,1314,1313,1298,1312,1282,785,785,785,785,1040,1040,1025,1025,768,768,768,768,-766,-798,-830,-862,-895,-911,
  -927,-943,-959,-975,-991,-1007,-1023,-1039,-1055,-1070,1724,1647,-1103,-1119,1631,1767,1662,1738,1708,1723,-1135,
  1780,1615,1779,1599,1677,1646,1778,1583,-1151,1777,1567,1737,1692,1765,1722,1707,1630,1751,1661,1764,1614,1736,
  1676,1763,1750,1645,1598,1721,1691,1762,1706,1582,1761,1566,-1167,1749,1629,767,766,751,765,494,494,735,764,719,
  749,734,763,447,447,748,718,477,506,431,491,446,476,461,505,415,430,475,445,504,399,460,489,414,503,383,474,429,
  459,502,502,746,752,488,398,501,473,413,472,486,271,480,270,-1439,-1455,1357,-1471,-1487,-1503,1341,1325,-1519,
  1489,1463,1403,1309,-1535,1372,1448,1418,1476,1356,1462,1387,-1551,1475,1340,1447,1402,1386,-1567,1068,1068,1474,
  1461,455,380,468,440,395,425,410,454,364,467,466,464,453,269,409,448,268,432,1371,1473,1432,1417,1308,1460,1355,
  1446,1459,1431,1083,1083,1401,1416,1458,1445,1067,1067,1370,1457,1051,1051,1291,1430,1385,1444,1354,1415,1400,
  1443,1082,1082,1173,1113,1186,1066,1185,1050,-1967,1158,1128,1172,1097,1171,1081,-1983,1157,1112,416,266,375,400,
  1170,1142,1127,1065,793,793,1169,1033,1156,1096,1141,1111,1155,1080,1126,1140,898,898,808,808,897,897,792,792,
  1095,1152,1032,1125,1110,1139,1079,1124,882,807,838,881,853,791,-2319,867,368,263,822,852,837,866,806,865,-2399,
  851,352,262,534,534,821,836,594,594,549,549,593,593,533,533,848,773,579,579,564,578,548,563,276,276,577,576,306,
  291,516,560,305,305,275,259,-251,-892,-2058,-2620,-2828,-2957,-3023,-3039,1041,1041,1040,1040,769,769,769,769,256,
  256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,-511,-527,-543,-559,1530,-575,-591,1528,1527,1407,
  1526,1391,1023,1023,1023,1023,1525,1375,1268,1268,1103,1103,1087,1087,1039,1039,1523,-604,815,815,815,815,510,495,
  509,479,508,463,507,447,431,505,415,399,-734,-782,1262,-815,1259,1244,-831,1258,1228,-847,-863,1196,-879,1253,987,
  987,748,-767,493,493,462,477,414,414,686,669,478,446,461,445,474,429,487,458,412,471,1266,1264,1009,1009,799,799,
  -1019,-1276,-1452,-1581,-1677,-1757,-1821,-1886,-1933,-1997,1257,1257,1483,1468,1512,1422,1497,1406,1467,1496,
  1421,1510,1134,1134,1225,1225,1466,1451,1374,1405,1252,1252,1358,1480,1164,1164,1251,1251,1238,1238,1389,1465,
  -1407,1054,1101,-1423,1207,-1439,830,830,1248,1038,1237,1117,1223,1148,1236,1208,411,426,395,410,379,269,1193,
  1222,1132,1235,1221,1116,976,976,1192,1162,1177,1220,1131,1191,963,963,-1647,961,780,-1663,558,558,994,993,437,
  408,393,407,829,978,813,797,947,-1743,721,721,377,392,844,950,828,890,706,706,812,859,796,960,948,843,934,874,571,
  571,-1919,690,555,689,421,346,539,539,944,779,918,873,932,842,903,888,570,570,931,917,674,674,-2575,1562,-2591,
  1609,-2607,1654,1322,1322,1441,1441,1696,1546,1683,1593,1669,1624,1426,1426,1321,1321,1639,1680,1425,1425,1305,
  1305,1545,1668,1608,1623,1667,1592,1638,1666,1320,1320,1652,1607,1409,1409,1304,1304,1288,1288,1664,1637,1395,
  1395,1335,1335,1622,1636,1394,1394,1319,1319,1606,1621,1392,1392,1137,1137,1137,1137,345,390,360,375,404,373,1047,
  -2751,-2767,-2783,1062,1121,1046,-2799,1077,-2815,1106,1061,789,789,1105,1104,263,355,310,340,325,354,352,262,339,
  324,1091,1076,1029,1090,1060,1075,833,833,788,788,1088,1028,818,818,803,803,561,561,531,531,816,771,546,546,289,
  274,288,258,-253,-317,-381,-446,-478,-509,1279,1279,-811,-1179,-1451,-1756,-1900,-2028,-2189,-2253,-2333,-2414,
  -2445,-2511,-2526,1313,1298,-2559,1041,1041,1040,1040,1025,1025,1024,1024,1022,1007,1021,991,1020,975,1019,959,
  687,687,1018,1017,671,671,655,655,1016,1015,639,639,758,758,623,623,757,607,756,591,755,575,754,559,543,543,1009,
  783,-575,-621,-685,-749,496,-590,750,749,734,748,974,989,1003,958,988,973,1002,942,987,957,972,1001,926,986,941,
  971,956,1000,910,985,925,999,894,970,-1071,-1087,-1102,1390,-1135,1436,1509,1451,1374,-1151,1405,1358,1480,1420,
  -1167,1507,1494,1389,1342,1465,1435,1450,1326,1505,1310,1493,1373,1479,1404,1492,1464,1419,428,443,472,397,736,
  526,464,464,486,457,442,471,484,482,1357,1449,1434,1478,1388,1491,1341,1490,1325,1489,1463,1403,1309,1477,1372,
  1448,1418,1433,1476,1356,1462,1387,-1439,1475,1340,1447,1402,1474,1324,1461,1371,1473,269,448,1432,1417,1308,1460,
  -1711,1459,-1727,1441,1099,1099,1446,1386,1431,1401,-1743,1289,1083,1083,1160,1160,1458,1445,1067,1067,1370,1457,
  1307,1430,1129,1129,1098,1098,268,432,267,416,266,400,-1887,1144,1187,1082,1173,1113,1186,1066,1050,1158,1128,
  1143,1172,1097,1171,1081,420,391,1157,1112,1170,1142,1127,1065,1169,1049,1156,1096,1141,1111,1155,1080,1126,1154,
  1064,1153,1140,1095,1048,-2159,1125,1110,1137,-2175,823,823,1139,1138,807,807,384,264,368,263,868,838,853,791,867,
  822,852,837,866,806,865,790,-2319,851,821,836,352,262,850,805,849,-2399,533,533,835,820,336,261,578,548,563,577,
  532,532,832,772,562,562,547,547,305,275,560,515,290,290,288,258);
const TAB32 = Uint8Array.of(130,162,193,209,44,28,76,140,9,9,9,9,9,9,9,9,190,254,222,238,126,94,157,157,109,61,173,205);
const TAB33 = Uint8Array.of(252,236,220,204,188,172,156,140,124,108,92,76,60,44,28,12);
const TAB_AT = [0,32,64,98,0,132,180,218,292,364,426,538,648,746,0,1126,1460,1460,1460,1460,1460,1460,1460,1460,1842,1842,1842,1842,1842,1842,1842,1842];
const LINBITS = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,3,4,6,8,10,13,4,5,6,7,8,9,11,13];

// the widths of the bands at 44.1 kHz: of long blocks, of short ones, of both in one
const LONG = Uint8Array.of(4,4,4,4,4,4,6,6,8,8,10,12,16,20,24,28,34,42,50,54,76,158,0);
const SHORT = Uint8Array.of(4,4,4,4,4,4,4,4,4,4,4,4,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,18,18,18,22,22,22,30,30,30,56,56,56,0);
const MIXED = Uint8Array.of(4,4,4,4,4,4,6,6,4,4,4,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,18,18,18,22,22,22,30,30,30,56,56,56,0);

const PARTS = [[6, 5, 5, 5], [8, 9, 6, 12], [9, 9, 6, 12]];
const SLEN = [0, 1, 2, 3, 12, 5, 6, 7, 9, 10, 11, 13, 14, 15, 18, 19];
const PREAMP = [1, 1, 1, 1, 2, 2, 3, 3, 3, 2];

// n^(4/3), for -15...-1 and 0...128
const POW43 = Float64Array.of(
  0,-1,-2.519842,-4.326749,-6.349604,-8.54988,-10.902724,-13.390518,-16,-18.720754,-21.544347,-24.463781,-27.473142,
  -30.567351,-33.741992,-36.993181,0,1,2.519842,4.326749,6.349604,8.54988,10.902724,13.390518,16,18.720754,
  21.544347,24.463781,27.473142,30.567351,33.741992,36.993181,40.317474,43.711787,47.173345,50.699631,54.288352,
  57.937408,61.644865,65.408941,69.227979,73.100443,77.024898,81,85.024491,89.097188,93.216975,97.3828,101.593667,
  105.848633,110.146801,114.487321,118.869381,123.292209,127.755065,132.257246,136.798076,141.376907,145.993119,
  150.646117,155.335327,160.060199,164.820202,169.614826,174.443577,179.30598,184.201575,189.129918,194.09058,
  199.083145,204.10721,209.162385,214.248292,219.364564,224.510845,229.686789,234.892058,240.126328,245.38928,
  250.680604,256,261.347174,266.721841,272.123723,277.552547,283.008049,288.489971,293.99806,299.532071,305.091761,
  310.676898,316.287249,321.922592,327.582707,333.267377,338.976394,344.70955,350.466646,356.247482,362.051866,
  367.879608,373.730522,379.604427,385.501143,391.420496,397.362314,403.326427,409.312672,415.320884,421.350905,
  427.402579,433.47575,439.570269,445.685987,451.822757,457.980436,464.158883,470.35796,476.57753,482.817459,
  489.077615,495.357868,501.65809,507.978156,514.317941,520.677324,527.056184,533.454404,539.871867,546.308458,
  552.764065,559.238575,565.731879,572.24387,578.77444,585.323483,591.890898,598.476581,605.080431,611.702349,
  618.342238,625,631.67554,638.368763,645.079578);

// 2^((44 - i) / 4)
const GAIN = (() => {
  const g = new Float64Array(512);
  g.set([2048, 1722.1558584396073, 1448.1546878700494, 1217.7481473023104]);
  for (let i = 4; i < g.length; i++) g[i] = g[i - 4] / 2;
  return g;
})();

const PAN = [0, 1, 0.21132487, 0.78867513, 0.36602540, 0.63397460, 0.5, 0.5, 0.63397460, 0.36602540, 0.78867513, 0.21132487, 1, 0];
const ALIAS_S = Float64Array.of(0.85749293, 0.88174200, 0.94962865, 0.98331459, 0.99551782, 0.99916056, 0.99989920, 0.99999316);
const ALIAS_A = Float64Array.of(0.51449576, 0.47173197, 0.31337745, 0.18191320, 0.09457419, 0.04096558, 0.01419856, 0.00369997);
const TWID9 = Float64Array.of(
  0.73727734,0.79335334,0.84339145,0.88701083,0.92387953,0.95371695,0.97629601,0.99144486,0.99904822,0.67559021,
  0.60876143,0.53729961,0.46174861,0.38268343,0.30070580,0.21643961,0.13052619,0.04361938);
const TWID3 = Float64Array.of(0.79335334, 0.92387953, 0.99144486, 0.60876143, 0.38268343, 0.13052619);
const WINDOW = Float64Array.of(
  0.99904822, 0.99144486, 0.97629601, 0.95371695, 0.92387953, 0.88701083, 0.84339145, 0.79335334, 0.73727734,
  0.04361938, 0.13052619, 0.21643961, 0.30070580, 0.38268343, 0.46174861, 0.53729961, 0.60876143, 0.67559021);
const WINDOW_STOP = Float64Array.of(
  1, 1, 1, 1, 1, 1, 0.99144486, 0.92387953, 0.79335334, 0, 0, 0, 0, 0, 0, 0.13052619, 0.38268343, 0.60876143);
const SEC = Float64Array.of(
  10.19000816,0.50060302,0.50241929,3.40760851,0.50547093,0.52249861,2.05778098,0.51544732,0.56694406,1.48416460,
  0.53104258,0.64682180,1.16943991,0.55310392,0.78815460,0.97256821,0.58293498,1.06067765,0.83934963,0.62250412,
  1.72244716,0.74453628,0.67480832,5.10114861);
const WIN = Float64Array.of(
  -1,26,-31,208,218,401,-519,2063,2000,4788,-5517,7134,5959,35640,-39336,74992,-1,24,-35,202,222,347,-581,2080,1952,
  4425,-5879,7640,5288,33791,-41176,74856,-1,21,-38,196,225,294,-645,2087,1893,4063,-6237,8092,4561,31947,-43006,
  74630,-1,19,-41,190,227,244,-711,2085,1822,3705,-6589,8492,3776,30112,-44821,74313,-1,17,-45,183,228,197,-779,
  2075,1739,3351,-6935,8840,2935,28289,-46617,73908,-1,16,-49,176,228,153,-848,2057,1644,3004,-7271,9139,2037,26482,
  -48390,73415,-2,14,-53,169,227,111,-919,2032,1535,2663,-7597,9389,1082,24694,-50137,72835,-2,13,-58,161,224,72,
  -991,2001,1414,2330,-7910,9592,70,22929,-51853,72169,-2,11,-63,154,221,36,-1064,1962,1280,2006,-8209,9750,-998,
  21189,-53534,71420,-2,10,-68,147,215,2,-1137,1919,1131,1692,-8491,9863,-2122,19478,-55178,70590,-3,9,-73,139,208,
  -29,-1210,1870,970,1388,-8755,9935,-3300,17799,-56778,69679,-3,8,-79,132,200,-57,-1283,1817,794,1095,-8998,9966,
  -4533,16155,-58333,68692,-4,7,-85,125,189,-83,-1356,1759,605,814,-9219,9959,-5818,14548,-59838,67629,-4,7,-91,117,
  177,-106,-1428,1698,402,545,-9416,9916,-7154,12980,-61289,66494,-5,6,-97,111,163,-127,-1498,1634,185,288,-9585,
  9838,-8540,11455,-62684,65290);

// ---------------------------------------------------------------------------- one granule

// (the one that is being decoded: there is never more than one at a time)
const main = new Uint8Array(8192);                  // the bits of its frame, zeros after them
let bitAt = 0;
const spec = new Float64Array(2 * GRANULE), overlap = new Float64Array(2 * 288), lins = new Float64Array(33 * 64);
const tmp = new Float64Array(GRANULE), co = new Float64Array(9), si = new Float64Array(9);
const scf = new Float64Array(40), iscf = new Int32Array(40), slen = new Uint8Array(4);
const istPos = [new Uint8Array(40), new Uint8Array(40)];
const pcm = new Int16Array(2 * FRAME);

// n bits of b from bit p on (n <= 16)
const bitsAt = (b, p, n) => (b[p >> 3] << 16 | b[(p >> 3) + 1] << 8 | b[(p >> 3) + 2]) >> 24 - (p & 7) - n & (1 << n) - 1;

// What a frame says of its four parts (two granules, two channels)
function sideInfo(b, o, mono) {
  let p = 8 * o;
  const get = (n) => { const v = bitsAt(b, p, n); p += n; return v; };
  const channels = mono ? 1 : 2, back = get(9), parts = [];
  get(mono ? 5 : 3);
  const shared = [];
  for (let ch = 0; ch < channels; ch++) shared.push(get(4));
  for (let g = 0; g < 2; g++) {
    for (let ch = 0; ch < channels; ch++) {
      const t = { length: get(12), big: get(9), gain: get(8), scale: get(4), type: 0, mixed: 0, bands: LONG, longs: 22, shorts: 0,
                  tables: [0, 0, 0], regions: [0, 0, 255], sub: [0, 0, 0], preflag: 0, shift: 0, count1: 0, shared: g ? shared[ch] : 0 };
      if (t.big > 288) return null;
      if (get(1)) {
        t.type = get(2);
        if (!t.type) return null;
        t.mixed = get(1);
        t.regions = [7, 255, 255];
        if (t.type === 2) {
          t.shared = 0;
          if (t.mixed) { t.bands = MIXED; t.longs = 8; t.shorts = 30; }
          else { t.regions[0] = 8; t.bands = SHORT; t.longs = 0; t.shorts = 39; }
        }
        t.tables = [get(5), get(5), 0];
        t.sub = [get(3), get(3), get(3)];
      } else {
        t.tables = [get(5), get(5), get(5)];
        t.regions = [get(4), get(3), 255];
      }
      t.preflag = get(1);
      t.shift = get(1) + 1;
      t.count1 = get(1);
      parts.push(t);
    }
  }
  return { back, parts };
}

// The bands' factors, into scf
function scaleFactors(t, ms, ist) {
  const part = SLEN[t.scale], counts = PARTS[t.shorts ? (t.longs ? 1 : 2) : 0];
  slen[0] = slen[1] = part >> 2;
  slen[2] = slen[3] = part & 3;
  let k = 0, shared = t.shared;
  for (let i = 0; i < 4; i++, shared <<= 1) {
    for (const end = k + counts[i], n = slen[i]; k < end; k++) {
      if (!(shared & 8)) { ist[k] = n ? bitsAt(main, bitAt, n) : 0; bitAt += n; }
      iscf[k] = ist[k];
    }
  }
  iscf[k] = iscf[k + 1] = iscf[k + 2] = 0;
  if (t.shorts) {
    for (let i = 0; i < t.shorts; i++) iscf[t.longs + i] += t.sub[i % 3] << 3 - t.shift;
  } else if (t.preflag) for (let i = 0; i < 10; i++) iscf[11 + i] += PREAMP[i];
  const gain = 44 - (t.gain - 214 - (ms ? 2 : 0));
  for (let i = 0; i < t.longs + t.shorts; i++) scf[i] = GAIN[gain + (iscf[i] << t.shift)];
}

function pow43(x) {
  if (x < 129) return POW43[16 + x];
  let mult = 256;
  if (x < 1024) { mult = 16; x <<= 3; }
  const sign = 2 * x & 64, frac = ((x & 63) - sign) / ((x & ~63) + sign);
  return POW43[16 + (x + sign >> 6)] * (1 + frac * (4 / 3 + frac * (2 / 9))) * mult;
}

// The spectrum of one channel, into spec from d on; its bits end at limit
function huffman(d, t, limit) {
  const b = main, bands = t.bands, first = d;
  let next = bitAt >> 3, sh = (bitAt & 7) - 8, big = t.big, band = 0, f = 0, one = 0, np = 0;
  let cache = (b[next] << 24 | b[next + 1] << 16 | b[next + 2] << 8 | b[next + 3]) << (bitAt & 7);
  next += 4;
  for (let region = 0; big > 0; region++) {
    const table = t.tables[region], book = TAB_AT[table], lin = LINBITS[table];
    let count = t.regions[region];
    do {
      np = bands[band++] >> 1;
      one = scf[f++];
      for (let pairs = big < np ? big : np; pairs > 0; pairs--) {
        let w = 5, leaf = TABS[book + (cache >>> 27)];
        while (leaf < 0) {
          cache <<= w; sh += w;
          w = leaf & 7;
          leaf = TABS[book + (cache >>> 32 - w) - (leaf >> 3)];
        }
        cache <<= leaf >> 8; sh += leaf >> 8;
        for (let j = 0; j < 2; j++, leaf >>= 4) {
          let v = leaf & 15;
          if (v === 15 && lin) {
            v += cache >>> 32 - lin;
            cache <<= lin; sh += lin;
            while (sh >= 0) { cache |= b[next++] << sh; sh -= 8; }
            spec[d++] = cache < 0 ? -one * pow43(v) : one * pow43(v);
          } else spec[d++] = POW43[16 + v - 16 * (cache >>> 31)] * one;
          if (v) { cache <<= 1; sh++; }
        }
        while (sh >= 0) { cache |= b[next++] << sh; sh -= 8; }
      }
    } while ((big -= np) > 0 && --count >= 0);
  }
  // then fours of 0, 1 or -1, as far as the bits go
  const ones = t.count1 ? TAB33 : TAB32;
  for (np = 1 - big; d < first + GRANULE; d += 4) {
    let leaf = ones[cache >>> 28];
    if (!(leaf & 8)) leaf = ones[(leaf >> 3) + (cache << 4 >>> 32 - (leaf & 3))];
    cache <<= leaf & 7; sh += leaf & 7;
    if (next * 8 - 24 + sh > limit) break;
    if (!--np) { np = bands[band++] >> 1; if (!np) break; one = scf[f++]; }
    if (leaf & 128) { spec[d] = cache < 0 ? -one : one; cache <<= 1; sh++; }
    if (leaf & 64) { spec[d + 1] = cache < 0 ? -one : one; cache <<= 1; sh++; }
    if (!--np) { np = bands[band++] >> 1; if (!np) break; one = scf[f++]; }
    if (leaf & 32) { spec[d + 2] = cache < 0 ? -one : one; cache <<= 1; sh++; }
    if (leaf & 16) { spec[d + 3] = cache < 0 ? -one : one; cache <<= 1; sh++; }
    while (sh >= 0) { cache |= b[next++] << sh; sh -= 8; }
  }
  bitAt = limit;
}

function midSide(from, to) {
  for (let i = from; i < to; i++) {
    const a = spec[i], b = spec[i + GRANULE];
    spec[i] = a + b;
    spec[i + GRANULE] = a - b;
  }
}

// Bands kept once for both channels, with how much of each goes to either side
function intensity(right, ms) {
  const { bands } = right, n = right.longs + right.shorts, blocks = right.shorts ? 3 : 1, ist = istPos[1], top = [-1, -1, -1];
  for (let i = 0, r = GRANULE; i < n; r += bands[i++]) {
    for (let k = 0; k < bands[i]; k++) if (spec[r + k] !== 0) { top[i % 3] = i; break; }
  }
  if (right.longs) top[0] = top[1] = top[2] = Math.max(...top);
  for (let i = 0; i < blocks; i++) {
    const last = n - blocks + i, prev = last - blocks;
    ist[last] = top[i] >= prev ? 7 : ist[prev];     // (the last band: as the one below it)
  }
  for (let i = 0, o = 0; i < n; o += bands[i++]) {
    if (i > top[i % 3] && ist[i] < 7) {
      const s = ms ? 1.41421356 : 1, l = PAN[2 * ist[i]] * s, r = PAN[2 * ist[i] + 1] * s;
      for (let k = o; k < o + bands[i]; k++) { spec[k + GRANULE] = spec[k] * r; spec[k] *= l; }
    } else if (ms) midSide(o, o + bands[i]);
  }
}

// Short blocks: the three of each band, one sample of each in turn
function reorder(o, t) {
  let d = 0, s = o;
  for (let i = t.longs; t.bands[i]; i += 3) {
    const n = t.bands[i];
    for (let k = 0; k < n; k++, s++) { tmp[d++] = spec[s]; tmp[d++] = spec[s + n]; tmp[d++] = spec[s + 2 * n]; }
    s += 2 * n;
  }
  spec.set(tmp.subarray(0, d), o);
}

function antialias(o, bands) {
  for (; bands > 0; bands--, o += 18) {
    for (let i = 0; i < 8; i++) {
      const u = spec[o + 18 + i], d = spec[o + 17 - i];
      spec[o + 18 + i] = u * ALIAS_S[i] - d * ALIAS_A[i];
      spec[o + 17 - i] = u * ALIAS_A[i] + d * ALIAS_S[i];
    }
  }
}

function dct9(y) {
  let s0 = y[0], s2 = y[2], s4 = y[4], s6 = y[6], s8 = y[8];
  let t0 = s0 + s6 * 0.5;
  s0 -= s6;
  let t4 = (s4 + s2) * 0.93969262, t2 = (s8 + s2) * 0.76604444;
  s6 = (s4 - s8) * 0.17364818;
  s4 += s8 - s2;
  s2 = s0 - s4 * 0.5;
  y[4] = s4 + s0;
  s8 = t0 - t2 + s6;
  s0 = t0 - t4 + t2;
  s4 = t0 + t4 - s6;
  let s1 = y[1], s3 = y[3], s5 = y[5], s7 = y[7];
  s3 *= 0.86602540;
  t0 = (s5 + s1) * 0.98480775;
  t4 = (s5 - s7) * 0.34202014;
  t2 = (s1 + s7) * 0.64278761;
  s1 = (s1 - s5 - s7) * 0.86602540;
  s5 = t0 - s3 - t2;
  s7 = t4 - s3 - t0;
  s3 = t4 + s3 - t2;
  y[0] = s4 - s7;
  y[1] = s2 + s1;
  y[2] = s0 - s3;
  y[3] = s8 + s5;
  y[5] = s8 - s5;
  y[6] = s0 + s3;
  y[7] = s2 - s1;
  y[8] = s4 + s7;
}

function imdct36(o, v, window, bands) {
  for (; bands > 0; bands--, o += 18, v += 9) {
    co[0] = -spec[o];
    si[0] = spec[o + 17];
    for (let i = 0; i < 4; i++) {
      const a = spec[o + 4 * i + 1], b = spec[o + 4 * i + 2], c = spec[o + 4 * i + 3], d = spec[o + 4 * i + 4];
      si[8 - 2 * i] = a - b;
      co[1 + 2 * i] = a + b;
      si[7 - 2 * i] = d - c;
      co[2 + 2 * i] = -(c + d);
    }
    dct9(co);
    dct9(si);
    si[1] = -si[1]; si[3] = -si[3]; si[5] = -si[5]; si[7] = -si[7];
    for (let i = 0; i < 9; i++) {
      const old = overlap[v + i], c = co[i], s = si[i], w0 = TWID9[i], w1 = TWID9[9 + i], sum = c * w1 + s * w0;
      overlap[v + i] = c * w0 - s * w1;
      spec[o + i] = old * window[i] - sum * window[9 + i];
      spec[o + 17 - i] = old * window[9 + i] + sum * window[i];
    }
  }
}

// (x0, x1, x2) -> a[0..2]
function idct3(x0, x1, x2, a) {
  const m = x1 * 0.86602540, h = x0 - x2 * 0.5;
  a[1] = x0 + x2;
  a[0] = h + m;
  a[2] = h - m;
}

// One of the three short blocks at tmp[x...]: its first half and what is left from the one before
// go to dst[d..d + 6), its second half stays in overlap
function imdct12(x, dst, d, v) {
  idct3(-tmp[x], tmp[x + 6] + tmp[x + 3], tmp[x + 12] + tmp[x + 9], co);
  idct3(tmp[x + 15], tmp[x + 12] - tmp[x + 9], tmp[x + 6] - tmp[x + 3], si);
  si[1] = -si[1];
  for (let i = 0; i < 3; i++) {
    const old = overlap[v + i], sum = co[i] * TWID3[3 + i] + si[i] * TWID3[i];
    overlap[v + i] = co[i] * TWID3[i] - si[i] * TWID3[3 + i];
    dst[d + i] = old * TWID3[2 - i] - sum * TWID3[5 - i];
    dst[d + 5 - i] = old * TWID3[5 - i] + sum * TWID3[2 - i];
  }
}

function imdctShort(o, v, bands) {
  for (; bands > 0; bands--, o += 18, v += 9) {
    for (let i = 0; i < 18; i++) tmp[i] = spec[o + i];
    for (let i = 0; i < 6; i++) spec[o + i] = overlap[v + i];
    imdct12(0, spec, o + 6, v + 6);
    imdct12(1, spec, o + 12, v + 6);
    imdct12(2, overlap, v, v + 6);
  }
}

// From its bands to 18 rows of 32, the bands' samples in time
function toTime(ch, t) {
  const o = ch * GRANULE, v = ch * 288, longs = t.mixed ? 2 : 0;
  if (t.shorts) { reorder(o + 18 * longs, t); antialias(o, longs - 1); } else antialias(o, 31);
  if (longs) imdct36(o, v, WINDOW, longs);
  if (t.type === 2) imdctShort(o + 18 * longs, v + 9 * longs, 32 - longs);
  else imdct36(o + 18 * longs, v + 9 * longs, t.type === 3 ? WINDOW_STOP : WINDOW, 32 - longs);
  for (let b = o + 18; b < o + GRANULE; b += 36) for (let i = 1; i < 18; i += 2) spec[b + i] = -spec[b + i];
}

const x8 = new Float64Array(32);
function dct32(o) {
  const t = x8;
  for (let k = o; k < o + 18; k++) {
    for (let i = 0; i < 8; i++) {
      const x0 = spec[k + i * 18], x1 = spec[k + (15 - i) * 18], x2 = spec[k + (16 + i) * 18], x3 = spec[k + (31 - i) * 18];
      const t0 = x0 + x3, t1 = x1 + x2, t2 = (x1 - x2) * SEC[3 * i], t3 = (x0 - x3) * SEC[3 * i + 1];
      t[i] = t0 + t1;
      t[8 + i] = (t0 - t1) * SEC[3 * i + 2];
      t[16 + i] = t3 + t2;
      t[24 + i] = (t3 - t2) * SEC[3 * i + 2];
    }
    for (let x = 0; x < 32; x += 8) {
      let x0 = t[x], x1 = t[x + 1], x2 = t[x + 2], x3 = t[x + 3], x4 = t[x + 4], x5 = t[x + 5], x6 = t[x + 6], x7 = t[x + 7];
      let xt = x0 - x7; x0 += x7;
      x7 = x1 - x6; x1 += x6;
      x6 = x2 - x5; x2 += x5;
      x5 = x3 - x4; x3 += x4;
      x4 = x0 - x3; x0 += x3;
      x3 = x1 - x2; x1 += x2;
      t[x] = x0 + x1;
      t[x + 4] = (x0 - x1) * 0.70710677;
      x5 += x6;
      x6 = (x6 + x7) * 0.70710677;
      x7 += xt;
      x3 = (x3 + x4) * 0.70710677;
      x5 -= x7 * 0.198912367;
      x7 += x5 * 0.382683432;
      x5 -= x7 * 0.198912367;
      x0 = xt - x6; xt += x6;
      t[x + 1] = (xt + x7) * 0.50979561;
      t[x + 2] = (x4 + x3) * 0.54119611;
      t[x + 3] = (x0 - x5) * 0.60134488;
      t[x + 5] = (x0 + x5) * 0.89997619;
      t[x + 6] = (x4 - x3) * 1.30656302;
      t[x + 7] = (xt - x7) * 2.56291556;
    }
    let y = k;
    for (let i = 0; i < 7; i++, y += 72) {
      const s = t[24 + i] + t[25 + i];
      spec[y] = t[i];
      spec[y + 18] = t[16 + i] + s;
      spec[y + 36] = t[8 + i] + t[9 + i];
      spec[y + 54] = t[17 + i] + s;
    }
    spec[y] = t[7];
    spec[y + 18] = t[23] + t[31];
    spec[y + 36] = t[15];
    spec[y + 54] = t[31];
  }
}

const clip = (v) => (v >= 32767 ? 32767 : v <= -32768 ? -32768 : Math.floor(v + 0.5));

function edge(o, z) {                               // (the two samples of 32 the window leaves out)
  const l = lins;
  pcm[o] = clip((l[z + 896] - l[z]) * 29 + (l[z + 64] + l[z + 832]) * 213 + (l[z + 768] - l[z + 128]) * 459 + (l[z + 192] + l[z + 704]) * 2037 +
    (l[z + 640] - l[z + 256]) * 5153 + (l[z + 320] + l[z + 576]) * 6574 + (l[z + 512] - l[z + 384]) * 37489 + l[z + 448] * 75038);
  z += 2;
  pcm[o + 32] = clip(l[z + 896] * 104 + l[z + 768] * 1567 + l[z + 640] * 9727 + l[z + 512] * 64019 - l[z + 384] * 9975 - l[z + 256] * 45 + l[z + 128] * 146 - l[z] * 5);
}

// 18 rows of both channels into samples, pcm from p on
function synth(p) {
  dct32(0);
  dct32(GRANULE);
  for (let i = 0; i < 18; i += 2, p += 128) {
    const at = i * 64, z = at + 960, r = i + GRANULE;
    lins[z + 60] = spec[i + 288]; lins[z + 61] = spec[r + 288]; lins[z + 62] = spec[i]; lins[z + 63] = spec[r];
    lins[z + 124] = spec[i + 289]; lins[z + 125] = spec[r + 289]; lins[z + 126] = spec[i + 1]; lins[z + 127] = spec[r + 1];
    edge(p + 1, at + 61);
    edge(p + 65, at + 125);
    edge(p, at + 60);
    edge(p + 64, at + 124);
    for (let k = 14, w = 0; k >= 0; k--, w += 16) {
      const c = z + 4 * k, up = 18 * (31 - k), down = 18 * (1 + k);
      lins[c] = spec[i + up]; lins[c + 1] = spec[r + up]; lins[c + 2] = spec[i + up + 1]; lins[c + 3] = spec[r + up + 1];
      lins[c + 64] = spec[i + down + 1]; lins[c + 65] = spec[r + down + 1]; lins[c - 62] = spec[i + down]; lins[c - 61] = spec[r + down];
      const w0 = WIN[w], w1 = WIN[w + 1], w2 = WIN[w + 2], w3 = WIN[w + 3], w4 = WIN[w + 4], w5 = WIN[w + 5], w6 = WIN[w + 6], w7 = WIN[w + 7];
      const w8 = WIN[w + 8], w9 = WIN[w + 9], wa = WIN[w + 10], wb = WIN[w + 11], wc = WIN[w + 12], wd = WIN[w + 13], we = WIN[w + 14], wf = WIN[w + 15];
      for (let j = 0; j < 4; j++) {
        const q = c + j;
        const z0 = lins[q], y0 = lins[q - 960], z1 = lins[q - 64], y1 = lins[q - 896], z2 = lins[q - 128], y2 = lins[q - 832], z3 = lins[q - 192], y3 = lins[q - 768];
        const z4 = lins[q - 256], y4 = lins[q - 704], z5 = lins[q - 320], y5 = lins[q - 640], z6 = lins[q - 384], y6 = lins[q - 576], z7 = lins[q - 448], y7 = lins[q - 512];
        const b = z0 * w1 + y0 * w0 + z1 * w3 + y1 * w2 + z2 * w5 + y2 * w4 + z3 * w7 + y3 * w6 + z4 * w9 + y4 * w8 + z5 * wb + y5 * wa + z6 * wd + y6 * wc + z7 * wf + y7 * we;
        const a = z0 * w0 - y0 * w1 + y1 * w3 - z1 * w2 + z2 * w4 - y2 * w5 + y3 * w7 - z3 * w6 + z4 * w8 - y4 * w9 + y5 * wb - z5 * wa + z6 * wc - y6 * wd + y7 * wf - z7 * we;
        // (j: 0 left, 1 right; 2 and 3 the same, 32 samples later)
        const o = p + (j & 1) + (j & 2) * 32;
        pcm[o + 30 - 2 * k] = clip(a);
        pcm[o + 34 + 2 * k] = clip(b);
      }
    }
  }
  lins.copyWithin(0, 18 * 64, 33 * 64);
}

// ---------------------------------------------------------------------------- frames

// Frame f of those at `at`, the file's bytes from base on in b: its samples, in pcm. The bits
// of a frame may begin in the ones before it. (A half of it that lacks some is silence.)
function decodeFrame(b, base, at, f) {
  const o = at[f] - base, mono = isMono(b, o), start = dataStart(b, o), size = o + frameSize(b, o) - start;
  const side = size >= 0 && sideInfo(b, sideStart(b, o), mono);
  let lack = side ? side.back : 0;                  // (bytes; first they go in main, then the frame's own)
  for (let k = f - 1; lack && k >= 0 && at[k] >= base; k--) {
    const q = at[k] - base, from = dataStart(b, q), end = q + frameSize(b, q), n = Math.min(lack, Math.max(0, end - from));
    lack -= n;
    main.set(b.subarray(end - n, end), lack);
  }
  if (side) {
    main.set(b.subarray(start, start + size), side.back);
    main.fill(0, side.back + size);
  }
  const ms = !mono && (b[o + 3] & 0xe0) === 0x60, both = !mono && (b[o + 3] & 0xd0) === 0x50;
  bitAt = 0;
  for (let g = 0; g < 2; g++) {
    const parts = !side ? [] : mono ? [side.parts[g]] : side.parts.slice(2 * g, 2 * g + 2);
    spec.fill(0);
    if (side && bitAt >= 8 * lack) {
      parts.forEach((t, ch) => {
        const limit = bitAt + t.length;
        scaleFactors(t, ms, istPos[ch]);
        huffman(ch * GRANULE, t, limit);
      });
      if (both) intensity(parts[1], ms); else if (ms) midSide(0, GRANULE);
      parts.forEach((t, ch) => toTime(ch, t));
      if (mono) { spec.copyWithin(GRANULE, 0, GRANULE); overlap.copyWithin(288, 0, 288); }
    } else {
      for (const t of parts) bitAt += t.length;
      for (let ch = 0; ch < 2; ch++) toTime(ch, SILENCE);
    }
    synth(g * 2 * GRANULE);
  }
}
const SILENCE = { type: 0, mixed: 0, shorts: 0 };

export class Mp3 {
  constructor(blob, index) {
    this.blob = blob;
    this.index = index;
    this.size = Math.ceil(index.samples / SECTOR_SAMPLES) * SECTOR;
  }

  slice(from, to) { return { arrayBuffer: () => this.read(from, Math.min(to, this.size)) }; }

  async read(from, to) {
    const { at, skip, samples } = this.index, out = new Int16Array(Math.max(0, to - from) >> 1);
    const a = skip + from / 4, z = Math.min(skip + samples, skip + to / 4, at.length * FRAME);
    if (!(z > a)) return out.buffer;
    const first = Math.floor(a / FRAME), last = Math.floor((z - 1) / FRAME);
    // (the frame before, for what it leaves in the next; and the ones its bits may begin in)
    const warm = Math.max(0, first - 1);
    let far = warm;
    for (let n = 0; far > 0 && n < RESERVOIR; far--) n += at[far] - at[far - 1] - 38;
    const base = at[far], b = new Uint8Array(await this.blob.slice(base, at[last] + 1441).arrayBuffer());
    overlap.fill(0);
    lins.fill(0);
    for (let f = warm; f <= last; f++) {
      decodeFrame(b, base, at, f);
      const s = Math.max(a, f * FRAME), e = Math.min(z, (f + 1) * FRAME);
      if (e > s) out.set(pcm.subarray(2 * (s - f * FRAME), 2 * (e - f * FRAME)), 2 * (s - a));
    }
    return out.buffer;
  }
}
