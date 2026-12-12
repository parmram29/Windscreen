/** The parts of Overpass API JSON (`out geom`) that the import reads. */
export interface OsmNode {
  readonly type: 'node';
  readonly id: number;
  readonly lat: number;
  readonly lon: number;
  readonly tags?: Readonly<Record<string, string>>;
}

export interface OsmWay {
  readonly type: 'way';
  readonly id: number;
  /** Node ids along the way, in order. */
  readonly nodes: readonly number[];
  /** Position of each node, same order and length as `nodes`. */
  readonly geometry: readonly { readonly lat: number; readonly lon: number }[];
  readonly tags?: Readonly<Record<string, string>>;
}

export type OsmElement = OsmNode | OsmWay;

export interface OverpassResult {
  readonly elements: readonly OsmElement[];
}

/** Bounding box as Overpass takes it: south, west, north, east. */
export interface BBox {
  readonly south: number;
  readonly west: number;
  readonly north: number;
  readonly east: number;
}

/** Mainland Grenada, Carriacou and Petite Martinique, with a margin. */
export const GRENADA_BBOX: BBox = { south: 11.95, west: -61.85, north: 12.6, east: -61.35 };
