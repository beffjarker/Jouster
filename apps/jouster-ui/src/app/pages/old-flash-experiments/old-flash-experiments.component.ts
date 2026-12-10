import { ChangeDetectionStrategy, Component, inject, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { combineLatest, Observable, of } from 'rxjs';
import { catchError, map, shareReplay } from 'rxjs/operators';
import { PageTitleComponent } from '../../components/page-title/page-title.component';
import { OldFlashExperiment, OldFlashManifest } from './old-flash-experiments.model';

/** Folder in `public/` holding the converted pages and their manifest. */
export const OLD_FLASH_BASE = '/old-flash/';

/** Page file names the converter writes; anything else in the manifest is ignored. */
const PAGE_FILE = /^[A-Za-z0-9_-]+\.html$/;

/** Id of the style element added to an embedded page to widen its stage. */
export const FILL_COLUMN_STYLE_ID = 'jstr-fill-column';

/**
 * Embedded in this page, the stage fills the column instead of showing at its Flash size.
 * The player sets the canvas's width inline (hence !important) and its aspect-ratio, which
 * is left alone, so the movie keeps its original shape.
 */
const FILL_COLUMN_CSS = `
  html.embedded .stage-frame { width: 100%; }
  html.embedded #stage { width: 100% !important; max-width: none !important; height: auto !important; }
`;

/** The parts of a converted page's player (`window.flash.player`) used to redraw it sharper. */
interface EmbeddedPlayer {
  canvas: HTMLCanvasElement;
  scene: { width: number; height: number };
  dpr: number;
  render(): void;
}

/** Experiments from one source folder, as the list shows them. */
export interface OldFlashGroup {
  name: string;
  experiments: OldFlashExperiment[];
}

/** Heading for experiments whose folder holds no others. */
export const OTHER_GROUP = 'Other experiments';

/**
 * Groups experiments by the folder their SWF came from, titles in natural order
 * (sketch2 before sketch10). A folder with a single file goes under OTHER_GROUP,
 * which comes last.
 */
export function groupExperiments(experiments: OldFlashExperiment[]): OldFlashGroup[] {
  const byFolder = new Map<string, OldFlashExperiment[]>();
  for (const e of experiments) {
    const at = e.source.lastIndexOf('/');
    const folder = at < 0 ? '' : e.source.slice(0, at);
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), e]);
  }
  const groups = new Map<string, OldFlashExperiment[]>();
  for (const [folder, items] of byFolder) {
    const name = folder && items.length > 1 ? folder : OTHER_GROUP;
    groups.set(name, [...(groups.get(name) ?? []), ...items]);
  }
  const natural = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  return Array.from(groups, ([name, items]) => ({
    name,
    experiments: [...items].sort((a, b) => natural(a.title, b.title)),
  })).sort((a, b) => (a.name === OTHER_GROUP ? 1 : b.name === OTHER_GROUP ? -1 : natural(a.name, b.name)));
}

interface OldFlashView {
  experiments: OldFlashExperiment[];
  groups: OldFlashGroup[];
  selected: OldFlashExperiment | null;
  frameUrl: SafeResourceUrl | null;
  pageUrl: string | null;
  failed: boolean;
}

/**
 * Lists the original 2001–2002 Flash experiments, converted from their SWF files
 * to canvas pages, and runs the selected one in an iframe. The selection lives in
 * the `?experiment=<slug>` query parameter so it can be linked to.
 */
@Component({
  selector: 'jstr-old-flash-experiments',
  standalone: true,
  imports: [CommonModule, PageTitleComponent],
  templateUrl: './old-flash-experiments.component.html',
  styleUrls: ['./old-flash-experiments.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OldFlashExperimentsComponent implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  /** Keeps the iframe as tall as its page while the page resizes (e.g. the stage scaling down). */
  private frameObserver?: ResizeObserver;

  private readonly manifest$: Observable<{ experiments: OldFlashExperiment[]; failed: boolean }> = this.http
    .get<OldFlashManifest>(`${OLD_FLASH_BASE}manifest.json`)
    .pipe(
      map((manifest) => ({
        experiments: (manifest.experiments ?? []).filter((e) => PAGE_FILE.test(e.page)),
        failed: false,
      })),
      catchError(() => of({ experiments: [] as OldFlashExperiment[], failed: true })),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

  public readonly view$: Observable<OldFlashView> = combineLatest([this.manifest$, this.route.queryParamMap]).pipe(
    map(([{ experiments, failed }, params]) => {
      const wanted = params.get('experiment');
      const groups = groupExperiments(experiments);
      const selected =
        experiments.find((e) => e.slug === wanted) ?? groups[0]?.experiments[0] ?? null;
      const pageUrl = selected ? `${OLD_FLASH_BASE}${selected.page}` : null;
      return {
        experiments,
        groups,
        selected,
        pageUrl,
        // Safe: the page name is checked against PAGE_FILE and always served from OLD_FLASH_BASE.
        frameUrl: pageUrl ? this.sanitizer.bypassSecurityTrustResourceUrl(pageUrl) : null,
        failed,
      };
    }),
  );

  public select(experiment: OldFlashExperiment): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { experiment: experiment.slug },
      queryParamsHandling: 'merge',
    });
  }

  /**
   * Widen the page's stage to the column and grow the iframe to the page's height, so the
   * movie and its code listing read as part of this page.
   */
  public fitFrame(frame: HTMLIFrameElement): void {
    this.frameObserver?.disconnect();
    const doc = frame.contentDocument;
    if (!doc?.documentElement) {
      return;
    }
    if (!doc.getElementById(FILL_COLUMN_STYLE_ID)) {
      const style = doc.createElement('style');
      style.id = FILL_COLUMN_STYLE_ID;
      style.textContent = FILL_COLUMN_CSS;
      (doc.head ?? doc.documentElement).appendChild(style);
    }
    const fit = (): void => {
      this.sharpen(frame);
      const height = `${doc.documentElement.scrollHeight}px`;
      if (frame.style.height !== height) {
        frame.style.height = height;
      }
    };
    fit();
    if (typeof ResizeObserver !== 'undefined' && doc.body) {
      // Resize on the next frame, not inside the observer's callback, which would loop
      this.frameObserver = new ResizeObserver(() => requestAnimationFrame(fit));
      this.frameObserver.observe(doc.body);
    }
  }

  /**
   * The player sizes its canvas's pixels for the Flash size; once the stage is stretched to the
   * column, give it enough pixels for its shown size so it stays sharp instead of blurring.
   */
  private sharpen(frame: HTMLIFrameElement): void {
    const win = frame.contentWindow as (Window & { flash?: { player?: EmbeddedPlayer } }) | null;
    const player = win?.flash?.player;
    if (!win || !player?.canvas || !player.scene?.width || !player.scene?.height) {
      return;
    }
    const scale = Math.max(1, player.canvas.clientWidth / player.scene.width);
    const ratio = (win.devicePixelRatio || 1) * scale;
    if (Math.abs(ratio - player.dpr) < 0.01) {
      return;
    }
    player.canvas.width = Math.round(player.scene.width * ratio);
    player.canvas.height = Math.round(player.scene.height * ratio);
    player.dpr = ratio;
    player.render();
  }

  public ngOnDestroy(): void {
    this.frameObserver?.disconnect();
  }

  public trackByName(_index: number, group: OldFlashGroup): string {
    return group.name;
  }

  public trackBySlug(_index: number, experiment: OldFlashExperiment): string {
    return experiment.slug;
  }
}
