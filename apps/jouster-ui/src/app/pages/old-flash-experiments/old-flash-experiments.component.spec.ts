import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, ParamMap, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import {
  groupExperiments,
  OLD_FLASH_BASE,
  OldFlashExperimentsComponent,
  OTHER_GROUP,
} from './old-flash-experiments.component';
import { OldFlashExperiment, OldFlashManifest } from './old-flash-experiments.model';

const experiment = (slug: string, overrides: Partial<OldFlashExperiment> = {}): OldFlashExperiment => ({
  slug,
  title: slug,
  source: `${slug}.swf`,
  date: '2002-09-29',
  width: 300,
  height: 300,
  fps: 30,
  frames: 1,
  swfVersion: 6,
  scripts: 2,
  warnings: [],
  status: 'ok',
  page: `${slug}.html`,
  ...overrides,
});

describe('OldFlashExperimentsComponent', () => {
  let spectator: Spectator<OldFlashExperimentsComponent>;
  let http: HttpTestingController;
  let queryParams: BehaviorSubject<ParamMap>;

  const createComponent = createComponentFactory({
    component: OldFlashExperimentsComponent,
    detectChanges: false,
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: Router, useValue: { navigate: jest.fn() } },
    ],
  });

  const respond = (manifest: Partial<OldFlashManifest>) => {
    http.expectOne(`${OLD_FLASH_BASE}manifest.json`).flush({ generated: '2026-12-09', experiments: [], ...manifest });
    spectator.detectChanges();
  };

  beforeEach(() => {
    queryParams = new BehaviorSubject<ParamMap>(convertToParamMap({}));
    spectator = createComponent({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: queryParams.asObservable(), snapshot: { data: {} } },
        },
      ],
    });
    http = spectator.inject(HttpTestingController);
    spectator.detectChanges();
  });

  afterEach(() => http.verify());

  it('lists every experiment in the manifest and selects the first listed by default', () => {
    respond({ experiments: [experiment('pinwheel'), experiment('follow', { swfVersion: 4 })] });

    expect(spectator.queryAll('[data-cy="old-flash-item"]')).toHaveLength(2);
    expect(spectator.query('[data-cy="old-flash-title"]')).toHaveText('follow');
    expect(spectator.query('[data-cy="old-flash-frame"]')?.getAttribute('src')).toBe(`${OLD_FLASH_BASE}follow.html`);
  });

  it('groups experiments by source folder under headings', () => {
    respond({
      experiments: [
        experiment('pinwheel'),
        experiment('sketch10', { source: 'sketch/sketch10.swf' }),
        experiment('sketch2', { source: 'sketch/sketch2.swf' }),
      ],
    });

    expect(spectator.queryAll('.group-name').map((h) => h.textContent?.trim())).toEqual([
      'sketch 2',
      `${OTHER_GROUP} 1`,
    ]);
    expect(spectator.queryAll('[data-cy="old-flash-item"] .card-title').map((t) => t.textContent)).toEqual([
      'sketch2',
      'sketch10',
      'pinwheel',
    ]);
  });

  it('opens the experiment named in the query string', () => {
    queryParams.next(convertToParamMap({ experiment: 'follow' }));
    respond({ experiments: [experiment('pinwheel'), experiment('follow')] });

    expect(spectator.query('[data-cy="old-flash-title"]')).toHaveText('follow');
    expect(spectator.query('[data-cy="old-flash-frame"]')?.getAttribute('src')).toBe(`${OLD_FLASH_BASE}follow.html`);
  });

  it('puts the chosen experiment in the query string', () => {
    respond({ experiments: [experiment('pinwheel'), experiment('follow')] });

    spectator.click(spectator.queryAll('[data-cy="old-flash-item"]')[1]);

    expect(spectator.inject(Router).navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { experiment: 'pinwheel' }, queryParamsHandling: 'merge' }),
    );
  });

  it('marks partially converted experiments', () => {
    respond({
      experiments: [experiment('sunflower_10', { status: 'partial', warnings: ['character type not rendered yet'] })],
    });

    expect(spectator.query('.badge')).toHaveText('Partial');
  });

  it('ignores manifest entries whose page is not a plain file name', () => {
    respond({ experiments: [experiment('evil', { page: '../../index.html' }), experiment('pinwheel')] });

    expect(spectator.queryAll('[data-cy="old-flash-item"]')).toHaveLength(1);
    expect(spectator.query('[data-cy="old-flash-frame"]')?.getAttribute('src')).toBe(`${OLD_FLASH_BASE}pinwheel.html`);
  });

  it('puts a folder with a single file under the other heading, last', () => {
    respond({});
    const groups = groupExperiments([
      experiment('tree', { source: 'christmasTree/tree.swf' }),
      experiment('wave2', { source: 'sinCosine/wave2.swf' }),
      experiment('circle', { source: 'sinCosine/circle.swf' }),
    ]);

    expect(groups.map((g) => g.name)).toEqual(['sinCosine', OTHER_GROUP]);
    expect(groups[0].experiments.map((e) => e.slug)).toEqual(['circle', 'wave2']);
  });

  it('says so when the manifest cannot be loaded', () => {
    http.expectOne(`${OLD_FLASH_BASE}manifest.json`).flush('missing', { status: 404, statusText: 'Not Found' });
    spectator.detectChanges();

    expect(spectator.query('[data-cy="old-flash-error"]')).toBeTruthy();
    expect(spectator.query('[data-cy="old-flash-frame"]')).toBeNull();
  });
});
