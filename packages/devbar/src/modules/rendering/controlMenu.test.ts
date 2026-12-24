/**
 * Picker control (menu) tests: trigger semantics, open/close, keyboard
 * navigation, selection, and surviving devbar re-renders.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DevBarControl } from '../../types.js';
import type { DevBarState } from '../types.js';
import { createControlElement } from './common.js';
import {
  closeControlMenu,
  focusedPickerTriggerId,
  reconcileControlMenu,
  restorePickerTriggerFocus,
} from './controlMenu.js';

function createMockState(): DevBarState {
  return {
    options: { showTooltips: false, accentColor: '#10b981' },
    activeTooltips: new Set(),
    settingsManager: { get: vi.fn() },
    render: vi.fn(),
  } as unknown as DevBarState;
}

const OPTIONS = [
  { value: 'ours', label: 'Ours', detail: '24 Dec' },
  { value: 'slider', label: 'Slider-first', detail: '23 Dec' },
  { value: 'maria', label: "Maria's layout", detail: '23 Dec' },
  { value: 'minimal', label: 'Minimal', detail: '4 Dec' },
];

function pickerControl(overrides: Partial<DevBarControl> = {}): DevBarControl {
  return {
    id: 'pricing-variant',
    label: 'Pricing: Ours',
    menuLabel: 'Pricing variant',
    options: OPTIONS,
    value: 'ours',
    onSelect: vi.fn(),
    ...overrides,
  };
}

/**
 * Mimic a devbar render: throw away the toolbar, render every control into a
 * fresh one, then reconcile the open menu (what render() does at its end).
 */
function renderBar(state: DevBarState, controls: DevBarControl[]): HTMLElement {
  document.querySelector('[data-test-toolbar]')?.remove();
  const toolbar = document.createElement('div');
  toolbar.setAttribute('data-devbar', 'true');
  toolbar.setAttribute('data-test-toolbar', '');
  for (const control of controls) {
    toolbar.appendChild(createControlElement(control, '#10b981', state));
  }
  document.body.appendChild(toolbar);
  reconcileControlMenu(state);
  return toolbar;
}

function trigger(): HTMLButtonElement {
  return document.querySelector('[data-devbar-menu-trigger]') as HTMLButtonElement;
}

function listbox(): HTMLElement | null {
  return document.querySelector('[role="listbox"]');
}

function options(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')];
}

function key(target: Element, keyName: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

let state: DevBarState;

afterEach(() => {
  closeControlMenu(state);
  document.body.textContent = '';
});

describe('picker trigger', () => {
  it('renders a menu-button trigger with a chevron', () => {
    state = createMockState();
    renderBar(state, [pickerControl()]);

    const el = trigger();
    expect(el.tagName).toBe('BUTTON');
    expect(el.getAttribute('aria-haspopup')).toBe('listbox');
    expect(el.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('.devbar-menu-trigger-label')?.textContent).toBe('Pricing: Ours');
    expect(el.querySelector('.devbar-menu-chevron')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('leaves plain button controls unchanged', () => {
    state = createMockState();
    const toolbar = renderBar(state, [{ id: 'reset', label: 'Reset', onClick: vi.fn() }]);
    const button = toolbar.querySelector('button')!;

    expect(button.textContent).toBe('Reset');
    expect(button.hasAttribute('aria-haspopup')).toBe(false);
    expect(button.hasAttribute('data-devbar-menu-trigger')).toBe(false);
  });

  it('is disabled when disabled or when there are no options', () => {
    state = createMockState();
    renderBar(state, [pickerControl({ disabled: true })]);
    expect(trigger().disabled).toBe(true);
    trigger().click();
    expect(listbox()).toBeNull();

    renderBar(state, [pickerControl({ options: [] })]);
    expect(trigger().disabled).toBe(true);
  });
});

describe('opening', () => {
  it('opens synchronously on click with the selected option focused', () => {
    state = createMockState();
    renderBar(state, [pickerControl({ value: 'maria' })]);

    trigger().click();

    const list = listbox();
    expect(list).not.toBeNull();
    expect(list!.getAttribute('data-devbar')).toBe('true');
    expect(list!.getAttribute('aria-label')).toBe('Pricing variant');
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(trigger().getAttribute('aria-controls')).toBe(list!.id);
    expect(options().map((o) => o.textContent)).toEqual([
      'Ours24 Dec',
      'Slider-first23 Dec',
      "\u2713Maria's layout23 Dec",
      'Minimal4 Dec',
    ]);
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual([
      'false',
      'false',
      'true',
      'false',
    ]);
    expect(document.activeElement).toBe(options()[2]);
  });

  it('opens with ArrowDown from the trigger, and ArrowUp focuses the last option when none is selected', () => {
    state = createMockState();
    renderBar(state, [pickerControl()]);
    key(trigger(), 'ArrowDown');
    expect(document.activeElement).toBe(options()[0]);
    closeControlMenu(state);

    renderBar(state, [pickerControl({ value: undefined })]);
    key(trigger(), 'ArrowUp');
    expect(document.activeElement).toBe(options()[3]);
  });

  it('opens with Enter or Space on the trigger keydown', () => {
    state = createMockState();
    renderBar(state, [pickerControl()]);
    const enter = key(trigger(), 'Enter');
    expect(enter.defaultPrevented).toBe(true);
    expect(listbox()).not.toBeNull();
    key(listbox()!, 'Escape');

    key(trigger(), ' ');
    expect(listbox()).not.toBeNull();
    expect(document.activeElement).toBe(options()[0]);
  });

  it('clicking the trigger again closes the menu', () => {
    state = createMockState();
    renderBar(state, [pickerControl()]);
    trigger().click();
    trigger().click();
    expect(listbox()).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('caps the height and scrolls for long option lists', () => {
    state = createMockState();
    const many = Array.from({ length: 30 }, (_, i) => ({
      value: `c${i}`,
      label: `Competitor ${i}`,
    }));
    renderBar(state, [pickerControl({ options: many, value: 'c0' })]);
    trigger().click();
    expect(listbox()!.style.overflowY).toBe('auto');
    expect(listbox()!.style.maxHeight).toMatch(/px$/);
  });

  it('opens upward from a bottom toolbar and downward from a top one', () => {
    state = createMockState();
    renderBar(state, [pickerControl()]);
    const rect = (top: number) =>
      ({ top, bottom: top + 24, left: 20, right: 140, width: 120, height: 24 }) as DOMRect;

    vi.spyOn(trigger(), 'getBoundingClientRect').mockReturnValue(rect(window.innerHeight - 40));
    trigger().click();
    expect(listbox()!.dataset.placement).toBe('top');
    expect(listbox()!.style.bottom).not.toBe('');
    closeControlMenu(state);

    vi.spyOn(trigger(), 'getBoundingClientRect').mockReturnValue(rect(16));
    trigger().click();
    expect(listbox()!.dataset.placement).toBe('bottom');
    expect(listbox()!.style.top).not.toBe('');
  });
});

describe('keyboard navigation', () => {
  it('moves with ArrowUp/ArrowDown/Home/End and type-ahead', () => {
    state = createMockState();
    renderBar(state, [pickerControl()]);
    trigger().click();
    const list = listbox()!;

    key(list, 'ArrowDown');
    expect(document.activeElement).toBe(options()[1]);
    key(list, 'End');
    expect(document.activeElement).toBe(options()[3]);
    key(list, 'ArrowDown');
    expect(document.activeElement).toBe(options()[3]);
    key(list, 'Home');
    expect(document.activeElement).toBe(options()[0]);
    key(list, 'ArrowUp');
    expect(document.activeElement).toBe(options()[0]);
    key(list, 'm');
    expect(document.activeElement).toBe(options()[2]);
    key(list, 'i');
    expect(document.activeElement).toBe(options()[3]);
    expect(options()[3].hasAttribute('data-active')).toBe(true);
    expect(list.getAttribute('aria-activedescendant')).toBe(options()[3].id);
  });

  it('Enter selects, calls onSelect with the value, closes and refocuses the trigger', () => {
    state = createMockState();
    const control = pickerControl();
    renderBar(state, [control]);
    trigger().click();
    key(listbox()!, 'ArrowDown');
    key(listbox()!, 'Enter');

    expect(control.onSelect).toHaveBeenCalledWith('slider');
    expect(listbox()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('Space selects', () => {
    state = createMockState();
    const control = pickerControl();
    renderBar(state, [control]);
    trigger().click();
    key(listbox()!, 'End');
    key(listbox()!, ' ');
    expect(control.onSelect).toHaveBeenCalledWith('minimal');
  });

  it('Escape closes, returns focus to the trigger and does not reach page handlers', () => {
    state = createMockState();
    const pageHandler = vi.fn();
    window.addEventListener('keydown', pageHandler);
    renderBar(state, [pickerControl()]);
    trigger().click();
    key(listbox()!, 'Escape');
    window.removeEventListener('keydown', pageHandler);

    expect(listbox()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(pageHandler).not.toHaveBeenCalled();
  });

  it('Tab closes and hands focus back to the trigger without blocking the Tab', () => {
    state = createMockState();
    renderBar(state, [pickerControl()]);
    trigger().click();
    const event = key(listbox()!, 'Tab');

    expect(listbox()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(event.defaultPrevented).toBe(false);
  });
});

describe('selection', () => {
  it('clicking an option selects it', () => {
    state = createMockState();
    const control = pickerControl();
    renderBar(state, [control]);
    trigger().click();
    options()[3].click();
    expect(control.onSelect).toHaveBeenCalledWith('minimal');
    expect(listbox()).toBeNull();
  });

  it('choosing the current value closes without calling onSelect', () => {
    state = createMockState();
    const control = pickerControl();
    renderBar(state, [control]);
    trigger().click();
    key(listbox()!, 'Enter');
    expect(control.onSelect).not.toHaveBeenCalled();
    expect(listbox()).toBeNull();
  });

  it('refocuses the new trigger when onSelect re-registers the control', () => {
    state = createMockState();
    const onSelect = vi.fn((value: string) => {
      renderBar(state, [pickerControl({ value, label: `Pricing: ${value}`, onSelect })]);
    });
    renderBar(state, [pickerControl({ onSelect })]);
    const oldTrigger = trigger();
    oldTrigger.click();
    options()[1].click();

    expect(trigger()).not.toBe(oldTrigger);
    expect(trigger().textContent).toContain('Pricing: slider');
    expect(document.activeElement).toBe(trigger());
  });
});

describe('closing and re-rendering', () => {
  it('closes on a pointerdown outside, but not on the trigger or inside the menu', () => {
    state = createMockState();
    renderBar(state, [pickerControl()]);
    trigger().click();

    trigger().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(listbox()).not.toBeNull();
    options()[1].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(listbox()).not.toBeNull();

    const outside = document.createElement('main');
    document.body.appendChild(outside);
    outside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(listbox()).toBeNull();
  });

  it('stays open across re-renders and re-registration, updating trigger and options', () => {
    state = createMockState();
    renderBar(state, [pickerControl()]);
    trigger().click();
    const list = listbox();
    key(list!, 'ArrowDown');

    // An unrelated re-render (metrics tick) replaces the trigger.
    renderBar(state, [pickerControl()]);
    expect(listbox()).toBe(list);
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(options()[1]);

    // The host re-registers with a new value and label.
    renderBar(state, [pickerControl({ value: 'minimal', label: 'Pricing: Minimal' })]);
    expect(listbox()).toBe(list);
    expect(trigger().textContent).toContain('Pricing: Minimal');
    expect(options()[3].getAttribute('aria-selected')).toBe('true');
    expect(options()[0].getAttribute('aria-selected')).toBe('false');
    // Focus stays on the option the user was on.
    expect(document.activeElement).toBe(options()[1]);
  });

  it('keeps keyboard focus on the trigger across a later re-render', () => {
    state = createMockState();
    renderBar(state, [pickerControl()]);
    trigger().focus();

    const focused = focusedPickerTriggerId();
    renderBar(state, [pickerControl()]);
    expect(document.activeElement).toBe(document.body);
    restorePickerTriggerFocus(focused);

    expect(focused).toBe('pricing-variant');
    expect(document.activeElement).toBe(trigger());
  });

  it('closes when its control is no longer rendered', () => {
    state = createMockState();
    renderBar(state, [pickerControl()]);
    trigger().click();
    renderBar(state, []);
    expect(listbox()).toBeNull();
  });
});
