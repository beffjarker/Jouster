/**
 * Shape of `old-flash/manifest.json`, written by the SWF-to-canvas converter
 * (`tools/swf2canvas.py` in the experiments project). Each entry is one original
 * Flash movie converted to a self-contained canvas page in `public/old-flash/`.
 */
export interface OldFlashExperiment {
  /** Unique id, also the page's file name without `.html` */
  slug: string;
  title: string;
  /** Path of the original SWF, relative to the experiments folder */
  source: string;
  /** Last-modified date of the original SWF (YYYY-MM-DD) */
  date: string;
  width: number;
  height: number;
  fps: number;
  /** Frames on the main timeline */
  frames: number;
  /** SWF (Flash Player) version the movie was published for */
  swfVersion: number;
  /** Number of ActionScript blocks listed on the page */
  scripts: number;
  /** Flash features the canvas player cannot render yet */
  warnings: string[];
  /** `partial` when there are warnings */
  status: 'ok' | 'partial';
  /** Page file name inside `old-flash/` */
  page: string;
}

export interface OldFlashManifest {
  generated: string;
  experiments: OldFlashExperiment[];
}
