/** What every part of the editor shares: the content, the selection, the design and the images. */
import { createContext, useContext } from 'react';
import type { Asset, Block, BlockType, Design, Settings } from '../../lib/types.ts';
import type { Doc } from './model.ts';

export type EditorKind = 'issue' | 'template' | 'welcome';

export interface EditorApi {
  kind: EditorKind;
  id: string;
  doc: Doc;
  /** The design with the brand under it. */
  design: Design;
  brand: Design | null;
  settings: Settings | null;
  ai: boolean;
  /** Custom fields subscribers have (personal tags). */
  fields: string[];
  narrow: boolean;
  change: (fn: (d: Doc) => Doc, key?: string) => void;
  setBlock: (id: string, fn: (b: Block) => Block, key?: string) => void;
  insert: (b: Block | BlockType, at: number, replace?: string) => string;
  remove: (id: string) => void;
  move: (id: string, to: number) => void;
  duplicate: (id: string) => void;
  breakStep: () => void;
  selected: string | null;
  select: (id: string | null) => void;
  assetUrl: (id: string) => string;
  addAsset: (a: Asset) => void;
  /** Phones: show the panel with the selected block's settings. */
  openSettings: () => void;
  /** Open the insert menu at an element (the "/" in an empty text block). */
  openInsert: (anchor: HTMLElement, at: number, replace?: string) => void;
  /** Show the design tab (a click on the header). */
  openDesign: () => void;
}

export const EditorCtx = createContext<EditorApi | null>(null);

export function useEditor(): EditorApi {
  const v = useContext(EditorCtx);
  if (v === null) throw new Error('useEditor outside the editor');
  return v;
}
