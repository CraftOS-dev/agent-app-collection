/**
 * The floor's shapes as the service operations answer them (pb_hooks/lib_floor.js).
 * Canvas units are centimetres of the room; x and y are the top left corner
 * of the unrotated box and rotation (degrees) turns it about its centre.
 */

export type LayerKind = 'table' | 'bar_seat' | 'wall' | 'label' | 'zone' | 'door';
export type TableShape = 'round' | 'square' | 'rect' | 'booth';
export type Availability = '' | 'online' | 'in_house' | 'walk_in';
export type TableState = 'free' | 'reserved' | 'seated' | 'ordered' | 'printed' | 'dirty' | 'blocked';
export type ManualStatus = 'free' | 'dirty' | 'blocked';

/** One layer of an area, as floor.items and floor.save answer it. */
export interface Layer {
  id: string;
  area: string;
  kind: LayerKind;
  label: string;
  shape: TableShape | '';
  seats: number;
  seats_min: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  z: number;
  locked: boolean;
  hidden: boolean;
  combinable: boolean;
  availability: Availability;
  status?: ManualStatus | undefined;
  status_at?: string | undefined;
  status_by?: string | undefined;
  status_note?: string | undefined;
}

export interface Area {
  id: string;
  name: string;
  sort: number;
  width: number;
  height: number;
  active: boolean;
  version: number;
  tables: number;
  seats: number;
}

/** The open check on a table (the oldest when two share it). */
export interface LiveCheck {
  id: string;
  number: number;
  covers: number;
  staff: string;
  opened_at: string;
  first_sent_at: string;
  printed_at: string;
  total_minor: number;
  courses_fired: number;
  courses_total: number;
  lines: number;
  ready: number;
  agent_draft: boolean;
  state: 'seated' | 'ordered' | 'printed';
}

export interface LiveLayer extends Layer {
  state?: TableState | undefined;
  check?: LiveCheck | null | undefined;
  checks?: number | undefined;
  covers?: number | undefined;
  section?: string | undefined;
  owner?: string | undefined;
}

export interface Section {
  id: string;
  name: string;
  tables: string[];
  staff: string;
  active: boolean;
  sort: number;
}

export interface Server {
  id: string;
  name: string;
  display_name: string;
  colour: number;
  photo?: string | undefined;
  role: { id: string; code: string; name: string };
}

export interface StaffBadge {
  id: string;
  name: string;
  display_name: string;
  colour: number;
  /** The stored photo file name ('' or missing: initials). */
  photo?: string | undefined;
}

export interface LiveCounts {
  tables: number;
  free: number;
  reserved: number;
  seated: number;
  ordered: number;
  printed: number;
  dirty: number;
  blocked: number;
  covers: number;
  seats_free: number;
}

/** floor.live */
export interface LiveFloor {
  outlet: string;
  now: string;
  areas: Area[];
  items: LiveLayer[];
  sections: Section[];
  servers: Server[];
  staff: Record<string, StaffBadge>;
  prefs: { dirty_after_paid: boolean };
  counts: LiveCounts;
}

/** floor.items */
export interface AreaLayers {
  outlet: string;
  areas: Area[];
  area: string;
  version: number;
  width: number;
  height: number;
  items: Layer[];
}

/** tables.suggest */
export interface Suggestion {
  covers: number;
  best: SuggestedTable | null;
  tables: SuggestedTable[];
  free: number;
  fits: number;
}

export interface SuggestedTable {
  id: string;
  label: string;
  kind: LayerKind;
  area: string;
  area_name: string;
  seats: number;
  seats_min: number;
  section: string;
  owner: string;
  availability: Availability;
}

/** What a tap on a table reports (FloorLive's onTable). */
export interface TableTap {
  table: string;
  label: string;
  check?: string | undefined;
}

export const SEATING: ReadonlySet<LayerKind> = new Set<LayerKind>(['table', 'bar_seat']);

export function isSeating(l: { kind: LayerKind }): boolean {
  return SEATING.has(l.kind);
}
