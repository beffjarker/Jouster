import { LifeMapEntry } from '../../services/life-map.service';
import { parseCalendarDate } from './calendar-date';

const HTML_ESCAPES = new Map<string, string>([
  ['&', '&amp;'],
  ['<', '&lt;'],
  ['>', '&gt;'],
  ['"', '&quot;'],
  ['\'', '&#39;'],
]);

/**
 * Escape a value for safe interpolation into HTML text or a quoted attribute.
 * Leaflet's `bindPopup` assigns string content via innerHTML, so every
 * user-controlled value placed in a popup must pass through this.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPES.get(ch) ?? ch);
}

const EXCERPT_LENGTH = 150;
const EXPAND_HINT = 'Click to read the full entry';
const COLLAPSE_HINT = 'Click to collapse';

/**
 * Popup markup for a life-map entry marker; all entry fields are escaped.
 *
 * When the entry has more to show than the excerpt (a longer description, tags), the card is marked
 * expandable and carries a hidden full-details block; {@link toggleEntryPopup} reveals it.
 */
export function buildEntryPopupHtml(entry: LifeMapEntry): string {
  const description = entry.description || '';
  const truncated = description.length > EXCERPT_LENGTH;
  const excerpt = truncated ? `${description.slice(0, EXCERPT_LENGTH)}...` : description;
  const dateStr = parseCalendarDate(entry.date).toLocaleDateString();
  const place = `${entry.location?.city || ''}, ${entry.location?.state || ''}`;
  const tags = (entry.tags ?? []).filter(Boolean);
  const expandable = truncated || tags.length > 0;

  const tagsHtml = tags.length
    ? `<p class="map-popup-tags">${tags.map((tag) => `#${escapeHtml(tag)}`).join(' ')}</p>`
    : '';
  const details = expandable
    ? `
          <div class="map-popup-full" hidden>
            <p class="map-popup-description">${escapeHtml(description)}</p>
            ${tagsHtml}
          </div>
          <span class="map-popup-hint">${EXPAND_HINT}</span>`
    : '';
  const attrs = expandable ? ' data-expandable="true" role="button" tabindex="0" aria-expanded="false"' : '';

  return `
        <div class="map-popup"${attrs}>
          <h4>${escapeHtml(entry.title)}</h4>
          <p class="map-popup-excerpt">${escapeHtml(excerpt)}</p>${details}
          <small>${escapeHtml(dateStr)} — ${escapeHtml(place)}</small>
        </div>
      `;
}

/**
 * Expand or collapse an entry popup card built by {@link buildEntryPopupHtml}.
 * No-op (returns false) for cards that are not expandable.
 *
 * @returns whether the card is expanded afterwards.
 */
export function toggleEntryPopup(card: HTMLElement): boolean {
  if (card.dataset['expandable'] !== 'true') {
    return false;
  }
  const expanded = card.getAttribute('aria-expanded') !== 'true';
  card.setAttribute('aria-expanded', String(expanded));
  card.classList.toggle('expanded', expanded);
  card.querySelector<HTMLElement>('.map-popup-excerpt')?.toggleAttribute('hidden', expanded);
  card.querySelector<HTMLElement>('.map-popup-full')?.toggleAttribute('hidden', !expanded);
  const hint = card.querySelector<HTMLElement>('.map-popup-hint');
  if (hint) {
    hint.textContent = expanded ? COLLAPSE_HINT : EXPAND_HINT;
  }
  return expanded;
}

/**
 * Wire click and keyboard (Enter/Space) toggling onto a freshly opened Leaflet popup element.
 * Leaflet rebuilds the element on every open, so listeners do not accumulate.
 *
 * @param popupEl the popup's root element
 * @param onToggle called after a toggle so the caller can re-fit the popup (e.g. `popup.update()`)
 */
export function attachPopupExpand(popupEl: HTMLElement | undefined, onToggle: () => void): void {
  const card = popupEl?.querySelector<HTMLElement>('.map-popup[data-expandable="true"]');
  if (!card) {
    return;
  }
  const toggle = (): void => {
    toggleEntryPopup(card);
    onToggle();
  };
  card.addEventListener('click', () => {
    // Let people select/copy text without collapsing the card.
    if (!window.getSelection()?.toString()) {
      toggle();
    }
  });
  card.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggle();
    }
  });
}

/** Popup markup for the fallback marker shown when no entries match the filters. */
export function buildFallbackPopupHtml(title: string, locationStr: string): string {
  return `
        <div class="map-popup">
          <h4>${escapeHtml(title)}</h4>
          <small>${escapeHtml(locationStr || 'No entries in the selected date range')}</small>
        </div>
      `;
}
