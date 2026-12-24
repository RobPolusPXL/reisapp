// De app draait in een browser; voor de tests volstaan een paar nagemaakte onderdelen.
import { readFile } from 'node:fs/promises';
globalThis.document = { addEventListener() {} };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.fetch = async p => ({ json: async () => JSON.parse(await readFile(new URL('../' + p, import.meta.url))) });
const { loadData } = await import('../js/data.js');
const { loadAirports } = await import('../js/airports.js');
await loadData();
await loadAirports();

export const flight = (id, from, to, date, f = {}) => ({ id, type: 'flight', date, f: { from, to, number: id, ...f } });
export const visit = (c, mode = 'plane') => ({ c, mode });
