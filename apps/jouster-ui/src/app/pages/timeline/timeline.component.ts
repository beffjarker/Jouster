import {
  Component, OnInit, OnDestroy, AfterViewInit, ViewChild, ViewEncapsulation, inject, ElementRef, HostListener,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import * as L from 'leaflet';
import { LifeMapService, LifeMapEntry, LifeMapEntryInput, GeocodeResult } from '../../services/life-map.service';
import { AuthService } from '../../services/auth.service';
import { TimelineSliderComponent } from '../../components/timeline-slider/timeline-slider.component';
import { PageTitleComponent } from '../../components/page-title/page-title.component';
import { SearchableSelectComponent } from '@jouster/shared/ui';
import { attachPopupExpand, buildEntryPopupHtml, buildFallbackPopupHtml } from './map-popup';
import { parseCalendarDate, toDateInputValue } from './calendar-date';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), ' +
  '[tabindex]:not([tabindex="-1"])';

/**
 * Raw image size limit. Base64 inflates uploads by ~4/3, so 4 MiB stays under the
 * 6 MB Lambda synchronous payload limit. Keep in sync with the backend MAX_IMAGE_BYTES.
 */
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/** Editable form model backing the add/edit entry panel. */
interface EntryFormModel {
  title: string;
  description: string;
  date: string;
  category: string;
  lat: number | null;
  lng: number | null;
  locationName: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  tags: string;
  images: string[];
}

@Component({
  selector: 'jstr-timeline',
  standalone: true,
  imports: [CommonModule, FormsModule, TimelineSliderComponent, PageTitleComponent, SearchableSelectComponent],
  templateUrl: './timeline.component.html',
  styleUrls: ['./leaflet.css', './timeline.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class TimelineComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild(TimelineSliderComponent) sliderComponent?: TimelineSliderComponent;
  @ViewChild('entryFormPanel') private entryFormPanel?: ElementRef<HTMLElement>;

  public currentDate = new Date();
  /** Birth date — slider minimum. Source: dev-tools/scripts/insert-life-events.js */
  public birthDate = new Date('1978-04-02');
  private map!: L.Map;
  private markerMap = new Map<string, L.Marker>();
  public entries: LifeMapEntry[] = [];
  public filteredEntries: LifeMapEntry[] = [];
  public selectedCategory = '';
  public selectedCity = '';
  public selectedTag = '';
  public sliderStartDate: Date | null = null;
  public sliderEndDate: Date | null = null;
  public showApproximate = true;
  public selectedEntry: LifeMapEntry | null = null;
  public fallbackEntry: LifeMapEntry | null = null;
  public isLoading = true;
  public errorMessage = '';
  public sortOrder: 'asc' | 'desc' = 'asc';
  private mapInitialized = false;

  // ----- Authenticated editing state -----
  public isAuthenticated = false;
  private authSub?: Subscription;

  public showEntryForm = false;
  public editingId: string | null = null;
  public saving = false;
  public formError = '';
  public entryForm: EntryFormModel = this.emptyForm();

  public geocodeQuery = '';
  public geocodeResults: GeocodeResult[] = [];
  public geocoding = false;
  public pickingLocation = false;
  /** Image uploads still in flight for the current draft; saving is blocked until they settle. */
  public pendingUploads = 0;
  /** Incremented whenever a draft is opened or closed so late upload results can be discarded. */
  private formSession = 0;
  /** Element focused before the editor opened, restored when it closes. */
  private formTrigger: HTMLElement | null = null;

  private readonly lifeMapService = inject(LifeMapService);
  private readonly authService = inject(AuthService);

  public ngOnInit() {
    this.authSub = this.authService.authenticated$.subscribe((authed) => {
      this.isAuthenticated = authed;
      // If the session ends while the editor is open, close it.
      if (!authed && this.showEntryForm) {
        this.closeForm();
      }
    });
    this.loadEntries();
  }

  public ngAfterViewInit() {
    // Map init deferred until data loads and DOM is ready
  }

  public ngOnDestroy() {
    this.authSub?.unsubscribe();
    if (this.map) {
      this.map.remove();
    }
  }

  /**
   * Load entries from DynamoDB via the backend API.
   */
  private loadEntries(): void {
    // Only show the loading state on the first load: it removes the map container
    // from the DOM, which would orphan an already-initialized Leaflet map on refresh.
    this.isLoading = !this.mapInitialized;
    this.errorMessage = '';

    this.lifeMapService.getEntries().subscribe({
      next: (entries) => {
        this.entries = entries;
        this.filterEntries();
        this.isLoading = false;

        // Initialize map after DOM updates (ngIf removes the div while loading)
        // Use increasing delays to ensure Angular has rendered the *ngIf div
        setTimeout(() => {
          this.tryInitMap();
        }, 50);
        setTimeout(() => {
          this.tryInitMap();
        }, 500);
        setTimeout(() => {
          this.tryInitMap();
        }, 1500);
      },
      error: (err) => {
        this.isLoading = false;
        this.errorMessage = 'Failed to load entries. Are you authenticated?';
        console.error('Life map load error:', err);
      }
    });
  }

  /**
   * Attempt to initialize the map. Only sets mapInitialized on success.
   */
  private tryInitMap(): void {
    if (this.mapInitialized) return;
    const el = document.getElementById('timeline-map');
    if (!el) return; // DOM not ready yet, will retry
    this.initializeMap();
    this.mapInitialized = true;
  }

  public initializeMap() {

    try {
      const center = this.getDefaultMapCenter();
      this.map = L.map('timeline-map').setView(center, 10);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(this.map);

      // Allow picking a location by clicking the map while editing an entry.
      this.map.on('click', (e: L.LeafletMouseEvent) => this.onMapClick(e));

      // Entry popup cards expand on click/Enter to show the full details.
      this.map.on('popupopen', (e: L.PopupEvent) =>
        attachPopupExpand(e.popup.getElement(), () => e.popup.update()));

      // Force size recalculation after DOM settles
      setTimeout(() => {
        if (this.map) {
          this.map.invalidateSize();
        }
      }, 300);

      setTimeout(() => {
        if (this.map) {
          this.map.invalidateSize();
        }
      }, 1000);

      // If entries already loaded, add to map
      if (this.entries.length > 0) {
        this.addEventsToMap();
      }
    } catch (e) {
      console.error('Map initialization error:', e);
    }
  }

  /**
   * Get the default map center from the latest residence entry.
   * Falls back to the latest entry of any category, then US center.
   */
  private getDefaultMapCenter(): [number, number] {
    const entry = this.getDefaultFallbackEntry();
    if (entry) {
      return [entry.location.lat, entry.location.lng];
    }
    return [39.8283, -98.5795];
  }

  /**
   * Get the latest residence entry with valid coordinates for fallback display.
   */
  private getDefaultFallbackEntry(): LifeMapEntry | null {
    const validEntries = this.entries
      .filter(e => e.location?.lat != null && e.location?.lng != null
        && !(e.location.lat === 0 && e.location.lng === 0))
      .sort((a, b) => parseCalendarDate(b.date).getTime() - parseCalendarDate(a.date).getTime());

    return validEntries.find(e => e.category === 'residence')
      || validEntries[0]
      || null;
  }

  /**
   * Literary color palette — maps category names to hex colors.
   * Each color is drawn from a literary work whose themes resonate with the category.
   */
  private readonly categoryColors: Record<string, string> = {
    personal: '#3498db',     // Wonderland Blue (Lewis Carroll)
    work: '#5d6d7e',         // Bartleby Slate (Herman Melville)
    travel: '#f39c12',       // Nautilus Gold (Jules Verne)
    milestone: '#2ecc71',    // Emerald City (L. Frank Baum)
    other: '#9b59b6',        // Usher Violet (Edgar Allan Poe)
    health: '#1abc9c',       // Frankenstein Teal (Mary Shelley)
    legal: '#e67e22',        // Dracula Amber (Bram Stoker)
    education: '#8e44ad',    // Cheshire Purple (Lewis Carroll)
    church: '#2980b9',       // Meditations Blue (Marcus Aurelius)
    career: '#2c3e50',       // Prince Iron (Niccolò Machiavelli)
    residence: '#d4a574',    // Hobbit Hearth (J.R.R. Tolkien)
    family: '#e74c3c',       // Little Women Red (Louisa May Alcott)
    relationship: '#e08283', // Pride & Prejudice Coral (Jane Austen)
    financial: '#6c7a3a',    // Gatsby Olive (F. Scott Fitzgerald)
    creative: '#d35400',     // Fahrenheit Orange (Ray Bradbury)
    spiritual: '#4a3680',    // Siddhartha Indigo (Hermann Hesse)
    military: '#7f8c8d',     // War & Peace Steel (Leo Tolstoy)
  };

  /**
   * Create a Leaflet DivIcon colored by category using an inline SVG marker pin.
   */
  private createCategoryIcon(category: string): L.DivIcon {
    const color = this.categoryColors[category] || '#3498db';
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="25" height="41" viewBox="0 0 25 41">
        <path d="M12.5 0C5.6 0 0 5.6 0 12.5C0 21.9 12.5 41 12.5 41S25 21.9 25 12.5C25 5.6 19.4 0 12.5 0Z"
              fill="${color}" stroke="#fff" stroke-width="1.5"/>
        <circle cx="12.5" cy="12.5" r="5" fill="#fff" opacity="0.9"/>
      </svg>`;

    return L.divIcon({
      html: svg,
      className: 'category-marker',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
    });
  }

  public addEventsToMap() {
    if (!this.map) return;

    // Clear existing markers
    this.map.eachLayer((layer: L.Layer) => {
      if (layer instanceof L.Marker) {
        this.map.removeLayer(layer);
      }
    });
    this.markerMap.clear();

    const bounds: L.LatLng[] = [];

    this.filteredEntries.forEach(entry => {
      // Check for valid coordinates (not null/undefined, and not 0,0)
      if (entry.location?.lat == null || entry.location?.lng == null) return;
      if (entry.location.lat === 0 && entry.location.lng === 0) return;

      const latLng = L.latLng(entry.location.lat, entry.location.lng);
      bounds.push(latLng);

      const icon = this.createCategoryIcon(entry.category);
      const marker = L.marker(latLng, { icon }).addTo(this.map);

      marker.bindPopup(buildEntryPopupHtml(entry), { maxWidth: 360 });

      // Store marker by entry ID for direct lookup
      this.markerMap.set(entry.id, marker);
    });

    // Auto-fit map to show all markers
    if (bounds.length > 0) {
      this.fallbackEntry = null;
      const latLngBounds = L.latLngBounds(bounds);
      this.map.fitBounds(latLngBounds, { padding: [30, 30], maxZoom: 12 });
    } else {
      // No filtered entries — show latest residence as a fallback marker
      this.fallbackEntry = this.getDefaultFallbackEntry();
      const center = this.getDefaultMapCenter();
      const latLng = L.latLng(center[0], center[1]);
      const icon = this.createCategoryIcon('residence');
      const marker = L.marker(latLng, { icon }).addTo(this.map);
      const fallbackTitle = this.fallbackEntry?.title || 'Current Location';
      const fallbackCity = this.fallbackEntry?.location?.city || '';
      const fallbackState = this.fallbackEntry?.location?.state || '';
      const locationStr = [fallbackCity, fallbackState].filter(Boolean).join(', ');
      marker.bindPopup(buildFallbackPopupHtml(fallbackTitle, locationStr));
      this.map.setView(latLng, 10);
    }
  }

  public filterEntries() {
    let result = [...this.entries];

    // Category filter
    if (this.selectedCategory) {
      result = result.filter(e => e.category === this.selectedCategory);
    }

    // City filter
    if (this.selectedCity) {
      result = result.filter(e => e.location?.city === this.selectedCity);
    }

    // Tag filter
    if (this.selectedTag) {
      result = result.filter(e => e.tags?.includes(this.selectedTag));
    }

    // Date range filter (driven by the timeline slider)
    if (this.sliderStartDate) {
      result = result.filter(e => parseCalendarDate(e.date) >= this.sliderStartDate!);
    }
    if (this.sliderEndDate) {
      result = result.filter(e => parseCalendarDate(e.date) <= this.sliderEndDate!);
    }

    // Approximate dates toggle
    if (!this.showApproximate) {
      result = result.filter(e => !e.tags?.includes('date-approximate'));
    }

    // Sort by date
    result.sort((a, b) => {
      const diff = parseCalendarDate(a.date).getTime() - parseCalendarDate(b.date).getTime();
      return this.sortOrder === 'asc' ? diff : -diff;
    });

    this.filteredEntries = result;

    // Update map markers when filter changes
    if (this.map) {
      this.addEventsToMap();
    }
  }

  public sortEvents() {
    this.filterEntries();
  }

  public onCategoryChange(value: string): void {
    this.selectedCategory = value;
    this.autoExpandIfNeeded();
    this.filterEntries();
  }

  public onCityChange(value: string): void {
    this.selectedCity = value;
    this.autoExpandIfNeeded();
    this.filterEntries();
  }

  public onTagChange(value: string): void {
    this.selectedTag = value;
    this.autoExpandIfNeeded();
    this.filterEntries();
  }

  /**
   * If the current filters match entries outside the slider range,
   * auto-expand the slider to include them.
   */
  private autoExpandIfNeeded(): void {
    if (!this.selectedCategory && !this.selectedCity && !this.selectedTag) return;

    // Apply category/city/tag filters (but NOT date range)
    let candidates = [...this.entries];
    if (this.selectedCategory) {
      candidates = candidates.filter(e => e.category === this.selectedCategory);
    }
    if (this.selectedCity) {
      candidates = candidates.filter(e => e.location?.city === this.selectedCity);
    }
    if (this.selectedTag) {
      candidates = candidates.filter(e => e.tags?.includes(this.selectedTag));
    }
    if (!this.showApproximate) {
      candidates = candidates.filter(e => !e.tags?.includes('date-approximate'));
    }

    if (candidates.length === 0) return;

    // Check if any candidates fall outside current slider range
    const dates = candidates.map(e => parseCalendarDate(e.date));
    const minDate = new Date(Math.min(...dates.map(d => d.getTime())));
    const maxDate = new Date(Math.max(...dates.map(d => d.getTime())));

    const needsExpand =
      (this.sliderStartDate && minDate < this.sliderStartDate) ||
      (this.sliderEndDate && maxDate > this.sliderEndDate);

    if (needsExpand && this.sliderComponent) {
      // Expand to cover all matching entries
      const newStart = this.sliderStartDate && minDate < this.sliderStartDate ? minDate : this.sliderStartDate!;
      const newEnd = this.sliderEndDate && maxDate > this.sliderEndDate ? maxDate : this.sliderEndDate!;
      this.sliderComponent.setRange(newStart, newEnd);
    }
  }

  /**
   * Handle date range changes from the timeline slider.
   * Called on slider init (default range) and on every drag.
   */
  public onSliderRangeChange(range: { start: Date; end: Date }): void {
    this.sliderStartDate = range.start;
    this.sliderEndDate = range.end;
    this.filterEntries();
  }

  public clearFilters() {
    this.selectedCategory = '';
    this.selectedCity = '';
    this.selectedTag = '';
    this.showApproximate = true;
    // Reset slider to its default range (last 2 years)
    if (this.sliderComponent) {
      this.sliderComponent.reset();
    }
    this.filterEntries();
  }

  public hasActiveFilters(): boolean {
    return !!(this.selectedCategory || this.selectedCity || this.selectedTag || !this.showApproximate);
  }

  public viewOnMap(entry: LifeMapEntry) {
    if (!this.map || !entry.location?.lat || !entry.location?.lng) return;

    this.map.setView([entry.location.lat, entry.location.lng], 14);

    // Close any open popup first, then open the correct one by entry ID
    this.map.closePopup();
    const marker = this.markerMap.get(entry.id);
    if (marker) {
      marker.openPopup();
    }
  }

  public selectEntry(entry: LifeMapEntry) {
    this.selectedEntry = this.selectedEntry?.id === entry.id ? null : entry;

    // Focus map on the selected entry's marker
    if (this.selectedEntry) {
      this.viewOnMap(this.selectedEntry);
    }
  }

  public getCities(): string[] {
    return [...new Set(this.dateFilteredEntries().map(e => e.location?.city).filter(Boolean))].sort() as string[];
  }

  public getTags(): string[] {
    const allTags = this.dateFilteredEntries().flatMap(e => e.tags || []);
    return [...new Set(allTags)].sort();
  }


  public getUniqueLocations(): string[] {
    return [...new Set(this.entries.map(e => e.location?.city || 'Unknown').filter(Boolean))];
  }

  public getCategories(): string[] {
    return [...new Set(this.dateFilteredEntries().map(e => e.category))];
  }

  /**
   * Returns entries filtered only by the current date range (not by category/city/tag).
   * Used to populate dropdown options so they reflect what's visible in the slider range.
   */
  private dateFilteredEntries(): LifeMapEntry[] {
    let result = [...this.entries];
    if (this.sliderStartDate) {
      result = result.filter(e => parseCalendarDate(e.date) >= this.sliderStartDate!);
    }
    if (this.sliderEndDate) {
      result = result.filter(e => parseCalendarDate(e.date) <= this.sliderEndDate!);
    }
    if (!this.showApproximate) {
      result = result.filter(e => !e.tags?.includes('date-approximate'));
    }
    return result;
  }

  public getMostActiveYear(): string {
    if (this.entries.length === 0) return 'N/A';
    const years = this.entries.map(e => parseCalendarDate(e.date).getFullYear()).filter(y => !isNaN(y));
    const counts: Record<number, number> = {};
    years.forEach(y => counts[y] = (counts[y] || 0) + 1);
    const best = Object.entries(counts).reduce((a, b) => a[1] > b[1] ? a : b);
    return `${best[0]} (${best[1]})`;
  }

  public getDateRange(): string {
    if (this.entries.length === 0) return 'N/A';
    const years = this.entries
      .map(e => parseCalendarDate(e.date).getFullYear())
      .filter(y => !isNaN(y));
    if (years.length === 0) return 'N/A';
    const first = Math.min(...years);
    const last = Math.max(...years);
    return `${first} – ${last}`;
  }

  /** Calendar-day Date for template display (avoids UTC-midnight shifting west of UTC). */
  public calendarDate(value: string): Date {
    return parseCalendarDate(value);
  }

  // ===================== Authenticated editing =====================

  /** Category options for the entry form (derived from the color palette). */
  public categoryOptions(): string[] {
    return Object.keys(this.categoryColors);
  }

  private emptyForm(): EntryFormModel {
    return {
      title: '', description: '', date: '', category: 'personal',
      lat: null, lng: null,
      locationName: '', street: '', city: '', state: '', zip: '', country: '',
      tags: '', images: [],
    };
  }

  public openAddForm(): void {
    this.editingId = null;
    this.entryForm = this.emptyForm();
    this.openForm();
  }

  public openEditForm(entry: LifeMapEntry): void {
    this.editingId = entry.id;
    this.entryForm = {
      title: entry.title,
      description: entry.description || '',
      date: toDateInputValue(entry.date),
      category: entry.category,
      lat: entry.location?.lat ?? null,
      lng: entry.location?.lng ?? null,
      locationName: entry.location?.name || '',
      street: entry.location?.street || '',
      city: entry.location?.city || '',
      state: entry.location?.state || '',
      zip: entry.location?.zip || '',
      country: entry.location?.country || '',
      tags: (entry.tags || []).join(', '),
      images: [...(entry.images || [])],
    };
    this.openForm();
  }

  /** Shared open logic: start a fresh draft session and move focus into the dialog. */
  private openForm(): void {
    this.formSession++;
    this.saving = false;
    this.pendingUploads = 0;
    this.pickingLocation = false;
    this.geocodeQuery = '';
    this.geocodeResults = [];
    this.formError = '';
    if (!this.showEntryForm) {
      this.formTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    this.showEntryForm = true;
    this.focusFormSoon();
  }

  /** Focus the first field once Angular has rendered the dialog. */
  private focusFormSoon(selector = FOCUSABLE_SELECTOR): void {
    setTimeout(() => {
      const target = this.entryFormPanel?.nativeElement.querySelector<HTMLElement>(selector)
        ?? this.entryFormPanel?.nativeElement.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      target?.focus();
    });
  }

  /** Close the form only when the backdrop itself was clicked (not the form body). */
  public onOverlayClick(event: Event): void {
    if (event.target === event.currentTarget && !this.pickingLocation) {
      this.closeForm();
    }
  }

  /**
   * Escape cancels map picking first, then closes the editor. Bound at document level
   * so it works even when focus is on the map or the trigger rather than inside the dialog.
   */
  @HostListener('document:keydown.escape')
  public onEscape(): void {
    if (!this.showEntryForm) return;
    if (this.pickingLocation) {
      this.cancelPickLocation();
    } else {
      this.closeForm();
    }
  }

  /** Keep Tab / Shift+Tab focus cycling inside the editor dialog. */
  public onFormKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || !this.entryFormPanel) return;
    const focusable = Array.from(
      this.entryFormPanel.nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !this.entryFormPanel.nativeElement.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !this.entryFormPanel.nativeElement.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  public closeForm(): void {
    this.formSession++;
    this.pendingUploads = 0;
    this.showEntryForm = false;
    this.pickingLocation = false;
    this.editingId = null;
    this.geocodeResults = [];
    const trigger = this.formTrigger;
    this.formTrigger = null;
    if (trigger?.isConnected) {
      setTimeout(() => trigger.focus());
    }
  }

  /** Resolve the address box to candidate coordinates via the backend. */
  public runGeocode(): void {
    const q = this.geocodeQuery.trim();
    if (q.length < 2) return;
    this.geocoding = true;
    this.formError = '';
    this.lifeMapService.geocode(q).subscribe({
      next: (results) => { this.geocodeResults = results; this.geocoding = false; },
      error: () => { this.geocoding = false; this.formError = 'Geocoding failed. Try a map click instead.'; },
    });
  }

  public selectGeocodeResult(r: GeocodeResult): void {
    this.entryForm.lat = r.lat;
    this.entryForm.lng = r.lng;
    if (!this.entryForm.city) this.entryForm.city = r.city;
    if (!this.entryForm.state) this.entryForm.state = r.state;
    if (!this.entryForm.country) this.entryForm.country = r.country;
    if (!this.entryForm.locationName) this.entryForm.locationName = r.displayName;
    this.geocodeResults = [];
    if (this.map) this.map.setView([r.lat, r.lng], 12);
  }

  /**
   * Toggle "click the map to set coordinates" mode. While picking, the dialog is
   * hidden and its backdrop lets clicks through to the map; the draft is preserved.
   */
  public togglePickLocation(): void {
    if (this.pickingLocation) {
      this.cancelPickLocation();
      return;
    }
    this.pickingLocation = true;
    document.getElementById('timeline-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  public cancelPickLocation(): void {
    this.pickingLocation = false;
    this.focusFormSoon('.pick-location-btn');
  }

  private onMapClick(e: L.LeafletMouseEvent): void {
    if (!this.pickingLocation || !this.showEntryForm) return;
    this.entryForm.lat = +e.latlng.lat.toFixed(6);
    this.entryForm.lng = +e.latlng.lng.toFixed(6);
    this.cancelPickLocation();
  }

  /** Read the chosen file, upload it, and attach the returned filename to the same draft. */
  public onImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) {
      this.formError = `Images must be ${MAX_IMAGE_BYTES / (1024 * 1024)} MB or smaller.`;
      input.value = '';
      return;
    }
    const session = this.formSession;
    const isCurrent = () => session === this.formSession;
    this.pendingUploads++;
    const settle = () => { if (isCurrent()) this.pendingUploads = Math.max(0, this.pendingUploads - 1); };

    const reader = new FileReader();
    reader.onload = () => {
      if (!isCurrent()) return;
      const dataUrl = reader.result as string;
      this.lifeMapService.uploadImage(dataUrl).subscribe({
        next: (filename) => {
          if (isCurrent()) this.entryForm.images.push(filename);
          settle();
        },
        error: () => {
          if (isCurrent()) this.formError = 'Image upload failed.';
          settle();
        },
      });
    };
    reader.onerror = () => {
      if (isCurrent()) this.formError = 'Could not read the image file.';
      settle();
    };
    reader.readAsDataURL(file);
    input.value = '';
  }

  public removeImage(filename: string): void {
    this.entryForm.images = this.entryForm.images.filter(f => f !== filename);
  }

  public saveEntry(): void {
    this.formError = '';
    if (this.pendingUploads > 0) {
      this.formError = 'Please wait for image uploads to finish before saving.';
      return;
    }
    const f = this.entryForm;
    if (!f.title.trim() || !f.date || f.lat == null || f.lng == null) {
      this.formError = 'Title, date, and a location (use address lookup or click the map) are required.';
      return;
    }

    const input: LifeMapEntryInput = {
      title: f.title.trim(),
      description: f.description.trim(),
      // Same storage format as before (UTC midnight), read back as a calendar date.
      date: `${f.date}T00:00:00.000Z`,
      category: f.category,
      location: {
        lat: f.lat,
        lng: f.lng,
        name: f.locationName.trim() || f.city.trim() || 'Location',
        street: f.street.trim() || undefined,
        city: f.city.trim() || undefined,
        state: f.state.trim() || undefined,
        zip: f.zip.trim() || undefined,
        country: f.country.trim() || undefined,
      },
      tags: f.tags.split(',').map(t => t.trim()).filter(Boolean),
      images: f.images,
    };

    this.saving = true;
    const session = this.formSession;
    const op = this.editingId
      ? this.lifeMapService.updateEntry(this.editingId, input)
      : this.lifeMapService.createEntry(input);

    op.subscribe({
      next: () => {
        this.loadEntries();
        // A late response must not close or reset a draft opened after this save started.
        if (session !== this.formSession) return;
        this.saving = false;
        this.closeForm();
      },
      error: (err) => {
        if (session !== this.formSession) return;
        this.saving = false;
        this.formError = 'Save failed. ' + (err?.error?.message || '');
      },
    });
  }

  public deleteEntry(entry: LifeMapEntry, event?: Event): void {
    event?.stopPropagation();
    if (!confirm(`Delete "${entry.title}"? This cannot be undone.`)) return;
    this.lifeMapService.deleteEntry(entry.id).subscribe({
      next: () => {
        if (this.selectedEntry?.id === entry.id) this.selectedEntry = null;
        this.loadEntries();
      },
      error: (err) => { this.errorMessage = 'Delete failed. ' + (err?.error?.message || ''); },
    });
  }
}
