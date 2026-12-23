/** The places of the game: every one has a road of its own. All of them are made out of the pieces of the stage of the film (pipeline/places); what differs lies in assets/places/<id>, everything else is shared.
 *  Nothing of the graphics in here. The page knows one place from its start to its end: another one means that the page is loaded again. */
export type PlaceId = 'trollvei' | 'birk' | 'vidda';
export interface PlaceSpec {
  id: PlaceId; name: string; /** one line in the menu */ note: string; /** the yellow sign: name and number */ sign: [string, string]; /** as on the time card */ stage: string; box: string;
  /** folder with the data that differ, inside of the assets; null = those of the film */ folder: string | null;
  /** no wood: nothing stands between the sun and the road */ bare: boolean;
  /** where the sun stands, degrees (azimuth like a heading), when its shadows are baked for this road (pipeline/sun/bake_places.py; the direction in frame.py there is the same). null = the suns of the film, and outside of its road none but the car throws a shadow */ sun: { azimuth: number; elevation: number } | null;
}
export const PLACES: Record<PlaceId, PlaceSpec> = {
  trollvei: { id: 'trollvei', name: 'Trollvei 84', note: 'Dark spruce forest', sign: ['Trollvei', '84'], stage: 'special stage 7', box: 'SS7', folder: null, bare: false, sun: null },
  birk: { id: 'birk', name: 'Bjørkedal 37', note: 'Golden birch wood', sign: ['Bjørkedal', '37'], stage: 'special stage 5', box: 'SS5', folder: 'places/birk', bare: false, sun: { azimuth: 20, elevation: 17 } },
  vidda: { id: 'vidda', name: 'Vindvidda 112', note: 'Open high moor', sign: ['Vindvidda', '112'], stage: 'special stage 3', box: 'SS3', folder: 'places/vidda', bare: true, sun: null },
};
export const PLACE_IDS = Object.keys(PLACES) as PlaceId[];
export const placeOf = (id: unknown): PlaceSpec => PLACES[id as PlaceId] ?? PLACES.trollvei;

/** Files of the stage that a place has of its own. */
const OWN = /^stage\/((track|road|land|scatter|props|light)\.pack|ground_light\.avif)$/;
/** Shadows of the wood, for a place with a sun of its own. */
const SUN = /^sun\//;
let now = PLACES.trollvei;
/** The place of this page. */
export const here = () => now;
export function settle(id: unknown) { now = placeOf(id); return now; }
/** Where a file of the stage lies for the place of this page. */
export const fileOf = (path: string) => now.folder && OWN.test(path) ? `${now.folder}/${path.slice(6)}` : now.sun && SUN.test(path) ? `${now.folder}/${path}` : path;
/** Does this page need the file? */
export const needed = (path: string) => path.startsWith('places/') ? !!now.folder && path.startsWith(now.folder + '/') : !(now.folder && OWN.test(path) || now.sun && SUN.test(path));
/** "Trollvei 84, special stage 7" */
export const title = (p = now) => `${p.name}, ${p.stage}`;
