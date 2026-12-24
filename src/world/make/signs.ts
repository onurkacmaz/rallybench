/** The sheet with everything that is written or drawn in the city: what lies where on it, and what it says. The picture itself is painted by src/render/town_signs.ts. All names are invented. */
export const SHEET = 2048;
/** x, y, width, height of a field, how many stand in a row, how many there are */
const FIELDS = { shop: [0, 0, 512, 64, 4, 48], poster: [0, 768, 512, 256, 4, 8], street: [0, 1280, 256, 32, 8, 32], traffic: [0, 1408, 128, 128, 10, 10], banner: [1280, 1408, 384, 128, 2, 2], panel: [0, 1536, 512, 128, 4, 4], symbol: [0, 1664, 128, 128, 16, 16], tall: [0, 1792, 64, 256, 32, 32] } as const;
export type Field = keyof typeof FIELDS;
/** Pixels of the field i. */
export function field(kind: Field, i: number): [number, number, number, number] { const [x, y, w, h, row, n] = FIELDS[kind], k = ((i % n) + n) % n; return [x + (k % row) * w, y + Math.floor(k / row) * h, w, h]; }
/** Texture coordinates of it: left, top, right, bottom; a little inside, so that the neighbours do not shine through. */
export function rect(kind: Field, i: number, inset = 1.5): [number, number, number, number] { const [x, y, w, h] = field(kind, i); return [(x + inset) / SHEET, (y + inset) / SHEET, (x + w - inset) / SHEET, (y + h - inset) / SHEET]; }

export const SHOPS = ['BAKERI LUNDE', 'KAFFE & KORN', 'APOTEK NORDLYS', 'RADIO RØR', 'SYKKELKJELLEREN', 'KINO LANTERNEN', 'HOTELL HAVBLIKK', 'FISK & FANGST', 'SOLHEIM BØKER', 'BLOMSTERKROKEN', 'GARN OG TRÅD', 'URMAKER BERGE', 'PIZZA VOLO', 'SUSHI KAI', 'BURGER 22', 'BAR NEONFISK', 'KIOSK 24', 'TANNLEGE TIND', 'KRØLL FRISØR', 'KLART SYN', 'JERNVARE STÅL', 'SKO & SÅLE', 'PLATERILLEN', 'LEKELOFTET', 'KVELDSMAT', 'TEHUSET', 'VINTERKLÆR', 'HAGE & JORD', 'RENSERI RASK', 'NATTKAFE', 'ISBAREN', 'LAMPEHUSET', 'GITARVERKET', 'BRUKTBUTIKKEN', 'SEKS HJUL', 'KART & KOMPASS', 'NUDLER NÅ', 'MATHALLEN', 'TRYKKERIET', 'TREVARE FURU', 'SPILLROMMET', 'STØVEL & SKO', 'DEKK & FELG', 'GULLSMED LIN', 'KEBAB KONGEN', 'GRØNT & GODT', 'FOTO BLINK', 'HAVNEKROA'];
export const TALL = ['HOTELL', 'KINO', 'TEATER', 'BAR', 'RADIO', 'JAZZ', 'CAFE', 'PIZZA', 'GARASJE', 'DISKO', 'BOWLING', 'SPA', 'APOTEK', 'KIOSK', 'NATT', 'MUSEUM'];
export const POSTERS: [string, string][] = [['NORDLYS', 'BATTERIER'], ['KVIST', 'KALD KAFFE'], ['FJORDFERGEN', 'HVER TIME'], ['RALLY', 'LYSHAVN 9'], ['TINDE', 'TELT & TUR'], ['BOBLE', 'BRUS MED SMAK'], ['LYDSPOR', 'NY PLATE NÅ'], ['MÅNE', 'SENGER']];
export const PANELS: [string, string][] = [['Sentrum', 'Havna'], ['Nordbyen', 'Broen'], ['Gamlebyen', 'Torget'], ['Verksteder', 'Containerhavn']];
/** Over the first and the last metre of the stage. */
export const BANNERS = ['START', 'FINISH'];
/** Traffic signs in the order of the variants of the thing 'sign': 0 = 50, 1 = stop, 2 = give way, 3 = right of way, 4 = no entry, 5 = one way, 6 = parking, 7 = 60, 8 = pedestrians, 9 = the course of the rally */
export const TRAFFIC = ['50', 'STOP', 'yield', 'way', 'no', 'one', 'P', '60', 'walk', 'rally'];
/** Fields of the row 'symbol' */
export const SYMBOLS = ['cup', 'pretzel', 'cross', 'fish', 'book', 'note', 'key', 'boot', 'scissors', 'star', 'moon', 'bolt', 'glass', 'wheel', 'arrow left', 'arrow right'];
