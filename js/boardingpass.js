// Boarding pass inlezen: streepjescode (PDF417 / Aztec / QR) lokaal decoderen en het IATA-BCBP-formaat uitlezen.
import { airlineByCode, loadAirlines } from './airlines.js';
import { loadAirports } from './airports.js';
import { newId } from './store.js';

const FORMATS = ['PDF417', 'Aztec', 'QRCode', 'DataMatrix'];

/** Geeft de tekst van de eerste streepjescode in een afbeelding, of null. */
async function readBarcodeText(file) {
  if ('BarcodeDetector' in globalThis) {
    try {
      const det = new BarcodeDetector({ formats: ['pdf417', 'aztec', 'qr_code', 'data_matrix'] });
      const bmp = await createImageBitmap(file);
      const res = await det.detect(bmp);
      if (res[0]?.rawValue) return res[0].rawValue;
    } catch { /* val terug op de ingebouwde decoder */ }
  }
  const { readBarcodes, prepareZXingModule } = await import('../vendor/zxing/reader.js');
  prepareZXingModule({ overrides: { locateFile: p => new URL('../vendor/zxing/' + p, import.meta.url).href } });
  const res = await readBarcodes(file, { formats: FORMATS, tryHarder: true, tryRotate: true, maxNumberOfSymbols: 1 });
  return res[0]?.text || null;
}

const CLASS_BY_CODE = { F: 'First', A: 'First', J: 'Business', C: 'Business', D: 'Business', Z: 'Business', I: 'Business', W: 'Premium economy', Y: 'Economy' };

// Op een boarding pass staat alleen de dag van het jaar, geen jaartal: kies het juiste jaar.
function dateFromJulian(day, start, end) {
  const iso = d => d.toISOString().slice(0, 10);
  const yOf = s => +String(s || '').slice(0, 4) || 0;
  const now = new Date(), ty = now.getFullYear();
  // kandidaten: de jaren van de reis (en het jaar erna als er nog geen einde is), anders vorig, dit en volgend jaar
  const years = start || end ? [...new Set([yOf(start), yOf(end), end ? 0 : yOf(start) + 1].filter(Boolean))] : [ty - 1, ty, ty + 1];
  const cands = years.map(y => new Date(Date.UTC(y, 0, day)));
  const inTrip = (start || end) && cands.find(d => (!start || iso(d) >= start) && (!end || iso(d) <= end));
  if (inTrip) return iso(inTrip);
  // geen reisdata (of buiten de reis): de datum die het dichtst bij vandaag ligt
  return iso(cands.reduce((a, b) => Math.abs(b - now) < Math.abs(a - now) ? b : a));
}

const titleCase = s => s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, m => m.toUpperCase());

/** Leest alle vluchten uit een IATA-BCBP-tekst (type M). Op één pas kunnen aansluitende vluchten samen staan. Leeg als het geen boarding pass is. */
export function parseBcbp(text, { start = '', end = '' } = {}) {
  const t = String(text || '');
  if (t[0] !== 'M' || t.length < 58) return [];
  const [sur, rest = ''] = t.slice(2, 22).trim().split('/');
  const first = rest.replace(/\s+(MR|MRS|MS|MISS|MSTR|DR)$/i, '').trim();
  const name = titleCase([first, sur].filter(Boolean).join(' '));
  const count = parseInt(t[1], 10) || 1, flights = [];
  // Elke vlucht: 37 vaste tekens, waarvan de laatste twee (hexadecimaal) zeggen hoeveel extra tekens er nog volgen.
  for (let at = 23; flights.length < count && t.length >= at + 29;) {
    const part = (from, len) => t.slice(at + from, at + from + len);
    const carrier = part(13, 3).trim(), num = part(16, 5).trim().replace(/^0+(?=\d)/, ''), day = parseInt(part(21, 3), 10);
    const from = part(7, 3), to = part(10, 3);
    if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) break;
    flights.push({
      name, pnr: part(0, 7).trim(), from, to, carrier,
      number: num ? `${carrier} ${num}` : carrier,
      date: day >= 1 && day <= 366 ? dateFromJulian(day, start, end) : '',
      seat: part(25, 4).trim().replace(/^0+/, ''), cls: CLASS_BY_CODE[part(24, 1)] || '',
    });
    const extra = parseInt(part(35, 2), 16);
    if (!Number.isFinite(extra)) break;
    at += 37 + extra;
  }
  return flights;
}

const SCAN_ERRORS = {
  decoder: 'Inlezen lukt niet op dit toestel.',
  'geen-code': 'Geen streepjescode gevonden. Probeer een scherpere foto.',
  'geen-boardingpass': 'Dit is geen boarding pass.',
};

/** Leest een foto van een boarding pass. Geeft { flights: [{ bp, airline }] } of { error: tekst voor de gebruiker }. */
export async function scanBoardingPass(file, trip = {}) {
  await Promise.all([loadAirlines(), loadAirports()]);
  let text;
  try { text = await readBarcodeText(file); } catch { return { error: SCAN_ERRORS.decoder }; }
  if (!text) return { error: SCAN_ERRORS['geen-code'] };
  const flights = parseBcbp(text, trip);
  if (!flights.length) return { error: SCAN_ERRORS['geen-boardingpass'] };
  return { flights: flights.map(bp => ({ bp, airline: airlineByCode(bp.carrier) })) };
}

/** Reiziger van een boarding pass, zoals bij een vlucht bewaard. */
export const paxOf = bp => ({ name: bp.name, seat: bp.seat, cls: bp.cls });

/** Maakt van een ingelezen boarding pass een vlucht voor in een reis. */
export function flightItem({ bp, airline }) {
  const company = airline?.name || bp.carrier;
  return {
    id: newId(), type: 'flight', name: [company, bp.number.split(' ').pop()].filter(Boolean).join(' ') || 'Vlucht',
    date: bp.date, note: '', score: '',
    f: {
      airline: company, ...(airline ? { airlineCode: airline.code } : {}),
      number: bp.number, from: bp.from, to: bp.to, ref: bp.pnr, pax: [paxOf(bp)],
    },
  };
}
