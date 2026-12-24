/** The places of the game: every one is a map of roads (assets/maps/<id>, made by pipeline/maps), a ring of 17 km that is the stage and roads across. What a road and the land beside it look like in detail comes from the old road of the place, 1.6 km long
 *  (assets/stage, and assets/places/<id> with what differs from it). The film (?film=150) still runs on the old road of Trollvei. Nothing of the graphics in here. The page knows one place from its start to its end: another one means that the page is loaded again. */
export type PlaceId = 'trollvei' | 'birk' | 'vidda' | 'havn';
export interface PlaceSpec {
  id: PlaceId; name: string; /** one line in the menu */ note: string; /** the yellow sign: name and number */ sign: [string, string]; /** as on the time card */ stage: string; box: string;
  /** folder with the data that differ, inside of the assets; null = those of the film */ folder: string | null; /** folder of its map, inside of the assets */ map: string;
  /** where the sun stands, degrees (azimuth like a heading), when its shadows are baked for this road (pipeline/sun/bake_places.py; the direction in frame.py there is the same). null = the suns of the film, whose shadows fit its road only */ sun: { azimuth: number; elevation: number } | null; /** a city, made by pipeline/maps/town.py: no old road stands behind it, its folder holds only its plan and its trees */ city?: boolean;
}
export const PLACES: Record<PlaceId, PlaceSpec> = {
  trollvei: { id: 'trollvei', name: 'Trollvei 84', note: 'Dark spruce forest', sign: ['Trollvei', '84'], stage: 'special stage 7', box: 'SS7', folder: null, map: 'maps/trollvei', sun: null },
  birk: { id: 'birk', name: 'Bjørkedal 37', note: 'Golden birch wood', sign: ['Bjørkedal', '37'], stage: 'special stage 5', box: 'SS5', folder: 'places/birk', map: 'maps/birk', sun: { azimuth: 20, elevation: 17 } },
  havn: { id: 'havn', name: 'Lyshavn 9', note: 'City lights and harbour', sign: ['Lyshavn', '9'], stage: 'special stage 9', box: 'SS9', folder: 'maps/havn', map: 'maps/havn', sun: { azimuth: -72, elevation: 15 }, city: true },
  vidda: { id: 'vidda', name: 'Vindvidda 112', note: 'Open high moor', sign: ['Vindvidda', '112'], stage: 'special stage 3', box: 'SS3', folder: 'places/vidda', map: 'maps/vidda', sun: { azimuth: -76.5, elevation: 6.9 } },
};
export const PLACE_IDS = Object.keys(PLACES) as PlaceId[];
export const placeOf = (id: unknown): PlaceSpec => PLACES[id as PlaceId] ?? PLACES.trollvei;

/** Files of the stage that a place has of its own. */
const OWN = /^stage\/((track|road|land|scatter|props|light)\.pack|ground_light\.avif)$/;
/** What only the film needs: its own drive, the finished mesh of its land, the shadows that are baked for its road. */
const FILM = /^(stage\/(land|run)\.pack$|sun\/)/;
/** What a city has of its own of those: trees. The others it does not need at all. */
const TREES = 'stage/scatter.pack';
let now = PLACES.trollvei, film = false;
/** The place of this page. */
export const here = () => now;
/** still = a frame of the film is shown: the old road and not the map */
export function settle(id: unknown, still = false) { now = placeOf(id); film = still; return now; }
/** Where a file of the stage lies for the place of this page. */
export const fileOf = (path: string) => now.folder && (now.city ? path === TREES : OWN.test(path)) ? `${now.folder}/${path.slice(6)}` : path;
/** Does this page need the file? */
export function needed(path: string): boolean {
  if (now.city && (OWN.test(path) || /^stage\/props_/.test(path))) return false;
  if (path.startsWith('maps/')) return !film && path.startsWith(now.map + '/'); if (path.startsWith('places/')) return !!now.folder && path.startsWith(now.folder + '/') && !/\/(land\.pack$|sun\/)/.test(path); return !(now.folder && OWN.test(path)) && (film || !FILM.test(path));
}
/** "Trollvei 84, special stage 7" */
export const title = (p = now) => `${p.name}, ${p.stage}`;
