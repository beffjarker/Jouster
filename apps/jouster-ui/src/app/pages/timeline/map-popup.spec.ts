import { LifeMapEntry } from '../../services/life-map.service';
import {
  attachPopupExpand,
  buildEntryPopupHtml,
  buildFallbackPopupHtml,
  escapeHtml,
  toggleEntryPopup,
} from './map-popup';

describe('map-popup', () => {
  const payload = '<img src=x onerror="alert(1)">';

  const entry = (overrides: Partial<LifeMapEntry> = {}): LifeMapEntry => ({
    id: '1',
    title: 'Trip',
    description: 'Short',
    date: '2020-01-01',
    category: 'travel',
    location: { lat: 1, lng: 2, name: 'Here', city: 'Portland', state: 'OR' },
    images: [],
    tags: [],
    ...overrides,
  } as LifeMapEntry);

  it('escapes all HTML-significant characters', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`))
      .toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });

  it('escapes title, description and location in entry popups', () => {
    const html = buildEntryPopupHtml(entry({
      title: payload,
      description: payload,
      location: { lat: 1, lng: 2, name: 'x', city: payload, state: payload },
    }));
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  });

  it('truncates long descriptions before escaping', () => {
    const html = buildEntryPopupHtml(entry({ description: 'a'.repeat(200) }));
    expect(html).toContain(`${'a'.repeat(150)}...`);
  });

  describe('expandable entry card', () => {
    const mount = (html: string): HTMLElement => {
      const root = document.createElement('div');
      root.innerHTML = html;
      return root;
    };

    it('includes the full escaped description and tags in a hidden block', () => {
      const long = `${'a'.repeat(200)}${payload}`;
      const root = mount(buildEntryPopupHtml(entry({ description: long, tags: ['school', payload] })));
      const full = root.querySelector('.map-popup-full') as HTMLElement;
      expect(full.hidden).toBe(true);
      expect(full.textContent).toContain(long);
      expect(full.textContent).toContain('#school');
      expect(root.querySelector('img')).toBeNull();
    });

    it('is not expandable when the description fits and there are no tags', () => {
      const root = mount(buildEntryPopupHtml(entry({ tags: [] })));
      const card = root.querySelector('.map-popup') as HTMLElement;
      expect(card.dataset['expandable']).toBeUndefined();
      expect(root.querySelector('.map-popup-full')).toBeNull();
      expect(toggleEntryPopup(card)).toBe(false);
    });

    it('toggles between excerpt and full details', () => {
      const root = mount(buildEntryPopupHtml(entry({ description: 'a'.repeat(200) })));
      const card = root.querySelector('.map-popup') as HTMLElement;
      const excerpt = root.querySelector('.map-popup-excerpt') as HTMLElement;
      const full = root.querySelector('.map-popup-full') as HTMLElement;

      expect(toggleEntryPopup(card)).toBe(true);
      expect(card.getAttribute('aria-expanded')).toBe('true');
      expect(excerpt.hidden).toBe(true);
      expect(full.hidden).toBe(false);
      expect(root.querySelector('.map-popup-hint')?.textContent).toBe('Click to collapse');

      expect(toggleEntryPopup(card)).toBe(false);
      expect(excerpt.hidden).toBe(false);
      expect(full.hidden).toBe(true);
    });

    it('expands on click and on Enter, and calls the resize callback', () => {
      const root = mount(buildEntryPopupHtml(entry({ description: 'a'.repeat(200) })));
      const card = root.querySelector('.map-popup') as HTMLElement;
      const onToggle = jest.fn();
      attachPopupExpand(root, onToggle);

      card.click();
      expect(card.getAttribute('aria-expanded')).toBe('true');
      card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      expect(card.getAttribute('aria-expanded')).toBe('false');
      card.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
      expect(card.getAttribute('aria-expanded')).toBe('false');
      expect(onToggle).toHaveBeenCalledTimes(2);
    });

    it('ignores a popup element with no expandable card', () => {
      expect(() => attachPopupExpand(undefined, jest.fn())).not.toThrow();
      expect(() => attachPopupExpand(mount(buildFallbackPopupHtml('Home', '')), jest.fn())).not.toThrow();
    });
  });

  it('escapes the fallback popup and supplies a default location message', () => {
    expect(buildFallbackPopupHtml(payload, payload)).not.toContain('<img');
    expect(buildFallbackPopupHtml('Home', '')).toContain('No entries in the selected date range');
  });
});
