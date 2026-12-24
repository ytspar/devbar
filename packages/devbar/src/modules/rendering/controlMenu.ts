/**
 * Picker controls: a custom control registered with `options` renders as a
 * trigger button that opens a listbox menu anchored to it.
 *
 * The menu is drawn by the devbar (a body-level `[data-devbar]` surface, like
 * tooltips, so the toolbar's own overflow and transforms cannot clip it) and
 * is built synchronously from the registered options: opening does no lazy
 * loading and no network work.
 *
 * The devbar re-renders its whole toolbar often (metrics, recording timer,
 * `registerControl`), which replaces the trigger element. The open menu lives
 * outside the toolbar and survives those renders: each render hands it the
 * new trigger and control, and `reconcileControlMenu` re-anchors it or closes
 * it when its control is gone.
 *
 * Keyboard behaviour follows the WAI-ARIA APG listbox popup pattern.
 */

import { DEVBAR_THEME, FONT_MONO, withAlpha } from '../../constants.js';
import type { DevBarControl, DevBarControlOption } from '../../types.js';
import {
  alignToAnchorHorizontally,
  clearAllTooltips,
  FLOATING_EDGE_PADDING_PX,
} from '../tooltips.js';
import type { DevBarState } from '../types.js';

/** APG typeahead: keys typed within this window extend the search string. */
const TYPEAHEAD_RESET_MS = 500;
/** Long option lists scroll inside the menu beyond this height. */
const MENU_MAX_HEIGHT_PX = 320;
/** Widest the menu grows before option text truncates. */
const MENU_MAX_WIDTH_PX = 320;
/** Space between the trigger and the menu. */
const MENU_GAP_PX = 6;

interface OpenMenu {
  owner: MenuOwner;
  control: DevBarControl;
  accentColor: string;
  trigger: HTMLButtonElement;
  listbox: HTMLDivElement;
  activeIndex: number;
  signature: string;
  typeahead: string;
  typeaheadTimer: ReturnType<typeof setTimeout> | null;
  removeListeners: () => void;
}

type MenuOwner = DevBarState | typeof DETACHED_OWNER;

/** Owner key for controls rendered without a devbar state (tests, embeds). */
const DETACHED_OWNER = {};

/** At most one picker menu is open per devbar instance. */
const openMenus = new WeakMap<object, OpenMenu>();

type InitialFocus = 'selected' | 'last';

/** True when `control` is a picker control (has an `options` list). */
export function isPickerControl(control: DevBarControl): boolean {
  return Array.isArray(control.options);
}

function ownerOf(state: DevBarState | undefined): MenuOwner {
  return state ?? DETACHED_OWNER;
}

function domSafeId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '-');
}

function listboxIdFor(control: DevBarControl): string {
  return `devbar-menu-${domSafeId(control.id)}`;
}

function optionsOf(control: DevBarControl): readonly DevBarControlOption[] {
  return control.options ?? [];
}

function selectedIndexOf(control: DevBarControl): number {
  return optionsOf(control).findIndex((option) => option.value === control.value);
}

function signatureOf(control: DevBarControl): string {
  return JSON.stringify([optionsOf(control), control.value, control.menuLabel ?? control.label]);
}

function getOpenMenu(owner: MenuOwner, controlId: string): OpenMenu | null {
  const menu = openMenus.get(owner);
  return menu && menu.control.id === controlId ? menu : null;
}

/** Whether the picker menu for `controlId` is open on this devbar. */
export function isControlMenuOpen(state: DevBarState | undefined, controlId: string): boolean {
  return getOpenMenu(ownerOf(state), controlId) !== null;
}

/** Find the live trigger for a control, after re-renders replaced it. */
function currentTrigger(menuTrigger: HTMLButtonElement, controlId: string): HTMLElement | null {
  if (menuTrigger.isConnected) return menuTrigger;
  for (const el of document.querySelectorAll<HTMLElement>('[data-devbar-menu-trigger]')) {
    if (el.dataset.devbarMenuTrigger === controlId) return el;
  }
  return null;
}

// ============================================================================
// Trigger wiring (called from createControlElement)
// ============================================================================

/**
 * Turn a custom-control button into a picker trigger: ARIA attributes, the
 * chevron, and the open/close handlers. If this control's menu is already
 * open (a re-render replaced the trigger), the menu adopts the new trigger
 * and refreshes its options without closing.
 */
export function wirePickerTrigger(
  trigger: HTMLButtonElement,
  control: DevBarControl,
  accentColor: string,
  state: DevBarState | undefined
): void {
  const owner = ownerOf(state);
  trigger.classList.add('devbar-menu-trigger');
  trigger.dataset.devbarMenuTrigger = control.id;
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');

  const chevron = document.createElement('span');
  chevron.className = 'devbar-menu-chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.textContent = '\u25BE';
  Object.assign(chevron.style, { flexShrink: '0', fontSize: '0.75em', lineHeight: '1' });
  trigger.appendChild(chevron);

  const disabled = control.disabled === true || optionsOf(control).length === 0;
  if (disabled) {
    trigger.disabled = true;
    return;
  }

  const toggle = () => {
    if (getOpenMenu(owner, control.id)) {
      closeMenu(owner, { returnFocus: true });
    } else {
      openMenu(owner, state, control, trigger, accentColor, 'selected');
    }
  };
  trigger.onclick = toggle;

  trigger.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      // Handled on keydown rather than via the native button click: Space
      // activates on keyup, and a toolbar re-render between the two (metrics,
      // recording timer) replaces the trigger and swallows the activation.
      event.preventDefault();
      event.stopPropagation();
      toggle();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    event.stopPropagation();
    const menu = getOpenMenu(owner, control.id);
    if (menu) {
      setActive(menu, menu.activeIndex, { focus: true });
      return;
    }
    openMenu(
      owner,
      state,
      control,
      trigger,
      accentColor,
      event.key === 'ArrowUp' ? 'last' : 'selected'
    );
  });

  // Keyup of the Space that opened the menu must not click the trigger again.
  trigger.addEventListener('keyup', (event) => {
    if (event.key === ' ') event.preventDefault();
  });

  const menu = getOpenMenu(owner, control.id);
  if (menu) {
    menu.trigger = trigger;
    menu.control = control;
    menu.accentColor = accentColor;
    trigger.setAttribute('aria-expanded', 'true');
    trigger.setAttribute('aria-controls', menu.listbox.id);
    refreshMenu(menu);
    // The trigger is attached later in this render pass; anchor once it is.
    queueMicrotask(() => reconcileOwner(owner));
  }
}

// ============================================================================
// Open / close / reconcile
// ============================================================================

function openMenu(
  owner: MenuOwner,
  state: DevBarState | undefined,
  control: DevBarControl,
  trigger: HTMLButtonElement,
  accentColor: string,
  initialFocus: InitialFocus
): void {
  closeMenu(owner, { returnFocus: false });
  // A hover tooltip on the trigger would sit where the menu opens.
  if (state) clearAllTooltips(state);

  const listbox = document.createElement('div');
  listbox.id = listboxIdFor(control);
  listbox.setAttribute('data-devbar', 'true');
  listbox.setAttribute('data-devbar-menu', 'true');
  listbox.setAttribute('role', 'listbox');
  listbox.className = 'devbar-menu';

  const menu: OpenMenu = {
    owner,
    control,
    accentColor,
    trigger,
    listbox,
    activeIndex: 0,
    signature: '',
    typeahead: '',
    typeaheadTimer: null,
    removeListeners: () => {},
  };

  styleListbox(menu);
  buildOptions(menu);
  listbox.addEventListener('keydown', (event) => onListboxKeydown(menu, event));

  document.body.appendChild(listbox);
  trigger.setAttribute('aria-expanded', 'true');
  trigger.setAttribute('aria-controls', listbox.id);
  openMenus.set(owner, menu);
  positionMenu(menu);

  const count = optionsOf(control).length;
  const selected = selectedIndexOf(control);
  const start = selected >= 0 ? selected : initialFocus === 'last' ? count - 1 : 0;
  setActive(menu, start, { focus: true });

  const onPointerDown = (event: PointerEvent | MouseEvent) => {
    const target = event.target as Node | null;
    if (!target) return;
    if (menu.listbox.contains(target)) return;
    const triggerEl = currentTrigger(menu.trigger, menu.control.id);
    if (triggerEl?.contains(target)) return; // the trigger's click toggles
    closeMenu(owner, { returnFocus: false });
  };
  const onViewportChange = (event: Event) => {
    if (event.target === menu.listbox) return; // scrolling the list itself
    positionMenu(menu);
  };
  document.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('scroll', onViewportChange, true);
  menu.removeListeners = () => {
    document.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('scroll', onViewportChange, true);
  };
}

function closeMenu(owner: MenuOwner, { returnFocus }: { returnFocus: boolean }): void {
  const menu = openMenus.get(owner);
  if (!menu) return;
  openMenus.delete(owner);
  menu.removeListeners();
  if (menu.typeaheadTimer) clearTimeout(menu.typeaheadTimer);
  menu.listbox.remove();
  menu.trigger.setAttribute('aria-expanded', 'false');
  menu.trigger.removeAttribute('aria-controls');
  if (returnFocus) {
    currentTrigger(menu.trigger, menu.control.id)?.focus();
  }
}

function reconcileOwner(owner: MenuOwner): void {
  const menu = openMenus.get(owner);
  if (!menu) return;
  if (!menu.trigger.isConnected) {
    // The control was unregistered, or the devbar collapsed.
    closeMenu(owner, { returnFocus: false });
    return;
  }
  positionMenu(menu);
}

/**
 * Called at the end of every devbar render: re-anchor the open menu to the
 * freshly rendered trigger, or close it if its control is no longer shown.
 */
export function reconcileControlMenu(state: DevBarState): void {
  reconcileOwner(state);
}

/**
 * Id of the picker trigger that has keyboard focus, if any. render() reads
 * this before it replaces the toolbar so focus can follow to the new trigger;
 * otherwise a metrics tick right after a keyboard selection drops focus.
 */
export function focusedPickerTriggerId(): string | null {
  const active = document.activeElement as HTMLElement | null;
  return active?.dataset?.devbarMenuTrigger ?? null;
}

/** Re-focus the re-rendered trigger for `controlId` (see focusedPickerTriggerId). */
export function restorePickerTriggerFocus(controlId: string | null): void {
  if (controlId === null) return;
  const active = document.activeElement;
  if (active && active !== document.body) return; // focus already moved on
  for (const el of document.querySelectorAll<HTMLElement>('[data-devbar-menu-trigger]')) {
    if (el.dataset.devbarMenuTrigger === controlId) {
      el.focus({ preventScroll: true });
      return;
    }
  }
}

/** Close the open picker menu, if any (devbar destroy, tests). */
export function closeControlMenu(state?: DevBarState): void {
  closeMenu(ownerOf(state), { returnFocus: false });
}

// ============================================================================
// Rendering
// ============================================================================

function styleListbox(menu: OpenMenu): void {
  const { accentColor } = menu;
  Object.assign(menu.listbox.style, {
    position: 'fixed',
    zIndex: '10004',
    boxSizing: 'border-box',
    margin: '0',
    padding: '4px 0',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    backgroundColor: 'var(--devbar-color-bg-elevated)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    border: `1px solid ${withAlpha(accentColor, 50)}`,
    borderRadius: '6px',
    boxShadow: `${DEVBAR_THEME.shadows.dropSm}, 0 0 0 1px ${withAlpha(accentColor, 10)}`,
    color: 'var(--devbar-color-text)',
    fontFamily: FONT_MONO,
    fontSize: '0.6875rem',
    outline: 'none',
  });
}

function buildOptions(menu: OpenMenu): void {
  const { control, listbox, accentColor } = menu;
  listbox.setAttribute('aria-label', control.menuLabel ?? control.label);
  while (listbox.firstChild) listbox.removeChild(listbox.firstChild);

  optionsOf(control).forEach((option, index) => {
    const selected = option.value === control.value;
    const row = document.createElement('div');
    row.id = `${listbox.id}-option-${index}`;
    row.className = 'devbar-menu-option';
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(selected));
    row.dataset.value = option.value;
    row.tabIndex = -1;
    Object.assign(row.style, {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      padding: '6px 10px',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      color: selected ? accentColor : 'inherit',
      fontWeight: selected ? '600' : '400',
    });

    const check = document.createElement('span');
    check.setAttribute('aria-hidden', 'true');
    check.textContent = selected ? '\u2713' : '';
    Object.assign(check.style, { width: '1em', flexShrink: '0', textAlign: 'center' });

    const label = document.createElement('span');
    label.className = 'devbar-menu-option-label';
    label.textContent = option.label;
    Object.assign(label.style, {
      flex: '1 1 auto',
      minWidth: '0',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    });

    row.append(check, label);
    if (option.detail) {
      const detail = document.createElement('span');
      detail.className = 'devbar-menu-option-detail';
      detail.textContent = option.detail;
      Object.assign(detail.style, {
        flexShrink: '0',
        marginLeft: 'auto',
        paddingLeft: '8px',
        opacity: '0.6',
        fontSize: '0.625rem',
      });
      row.appendChild(detail);
    }

    // mousemove, not mouseenter: a list scrolled under a resting pointer by
    // the keyboard must not steal the active option.
    row.addEventListener('mousemove', () => {
      if (menu.activeIndex !== index) setActive(menu, index, { focus: true, scroll: false });
    });
    row.addEventListener('click', () => selectOption(menu, index));
    listbox.appendChild(row);
  });

  menu.signature = signatureOf(control);
}

/** Rebuild the options after a re-register, keeping focus and scroll. */
function refreshMenu(menu: OpenMenu): void {
  const options = optionsOf(menu.control);
  if (menu.control.disabled || options.length === 0) {
    queueMicrotask(() => {
      if (openMenus.get(menu.owner) === menu) closeMenu(menu.owner, { returnFocus: false });
    });
    return;
  }
  if (signatureOf(menu.control) === menu.signature) return;

  const hadFocus = menu.listbox.contains(document.activeElement);
  const activeValue = menu.listbox.children[menu.activeIndex]?.getAttribute('data-value');
  const scrollTop = menu.listbox.scrollTop;
  buildOptions(menu);
  menu.listbox.scrollTop = scrollTop;

  let index = options.findIndex((option) => option.value === activeValue);
  if (index < 0) index = Math.max(0, selectedIndexOf(menu.control));
  setActive(menu, index, { focus: hadFocus, scroll: false });
}

function positionMenu(menu: OpenMenu): void {
  const { listbox, trigger } = menu;
  if (!trigger.isConnected) return;
  const rect = trigger.getBoundingClientRect();
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const pad = FLOATING_EDGE_PADDING_PX;

  // Measure the natural size first.
  Object.assign(listbox.style, {
    top: '',
    bottom: '',
    left: '0px',
    maxHeight: '',
    minWidth: `${Math.min(rect.width, viewportWidth - 2 * pad)}px`,
    maxWidth: `${Math.min(MENU_MAX_WIDTH_PX, viewportWidth - 2 * pad)}px`,
  });
  const naturalHeight = Math.min(listbox.scrollHeight, MENU_MAX_HEIGHT_PX);

  const spaceAbove = rect.top - MENU_GAP_PX - pad;
  const spaceBelow = viewportHeight - rect.bottom - MENU_GAP_PX - pad;
  // The devbar usually sits at the bottom: open toward the larger half,
  // flipping only when the preferred side cannot fit and the other has more room.
  const preferAbove = rect.top + rect.height / 2 > viewportHeight / 2;
  let above = preferAbove;
  if (preferAbove && naturalHeight > spaceAbove && spaceBelow > spaceAbove) above = false;
  if (!preferAbove && naturalHeight > spaceBelow && spaceAbove > spaceBelow) above = true;

  const space = Math.max(0, above ? spaceAbove : spaceBelow);
  listbox.style.maxHeight = `${Math.min(MENU_MAX_HEIGHT_PX, space)}px`;
  if (above) {
    listbox.style.bottom = `${viewportHeight - rect.top + MENU_GAP_PX}px`;
  } else {
    listbox.style.top = `${rect.bottom + MENU_GAP_PX}px`;
  }
  listbox.dataset.placement = above ? 'top' : 'bottom';
  alignToAnchorHorizontally(listbox, rect);
}

function setActive(
  menu: OpenMenu,
  index: number,
  { focus, scroll = true }: { focus: boolean; scroll?: boolean }
): void {
  const rows = menu.listbox.children;
  if (rows.length === 0) return;
  const next = Math.max(0, Math.min(index, rows.length - 1));
  menu.activeIndex = next;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as HTMLElement;
    const active = i === next;
    row.toggleAttribute('data-active', active);
    row.style.backgroundColor = active ? withAlpha(menu.accentColor, 13) : 'transparent';
  }
  const row = rows[next] as HTMLElement;
  menu.listbox.setAttribute('aria-activedescendant', row.id);
  if (focus) row.focus({ preventScroll: true });
  if (scroll) row.scrollIntoView?.({ block: 'nearest' });
}

function selectOption(menu: OpenMenu, index: number): void {
  const option = optionsOf(menu.control)[index];
  if (!option) return;
  const { control } = menu;
  closeMenu(menu.owner, { returnFocus: true });
  try {
    if (option.value !== control.value) control.onSelect?.(option.value);
  } finally {
    // onSelect usually re-registers the control, which replaces the trigger.
    currentTrigger(menu.trigger, control.id)?.focus();
  }
}

// ============================================================================
// Keyboard
// ============================================================================

function onListboxKeydown(menu: OpenMenu, event: KeyboardEvent): void {
  const { owner } = menu;
  const count = optionsOf(menu.control).length;
  const handled = () => {
    event.preventDefault();
    event.stopPropagation();
  };

  switch (event.key) {
    case 'ArrowDown':
      handled();
      setActive(menu, menu.activeIndex + 1, { focus: true });
      return;
    case 'ArrowUp':
      handled();
      setActive(menu, menu.activeIndex - 1, { focus: true });
      return;
    case 'Home':
    case 'PageUp':
      handled();
      setActive(menu, 0, { focus: true });
      return;
    case 'End':
    case 'PageDown':
      handled();
      setActive(menu, count - 1, { focus: true });
      return;
    case 'Enter':
      handled();
      selectOption(menu, menu.activeIndex);
      return;
    case ' ':
      handled();
      if (menu.typeahead) {
        typeahead(menu, ' ');
      } else {
        selectOption(menu, menu.activeIndex);
      }
      return;
    case 'Escape':
      handled();
      closeMenu(owner, { returnFocus: true });
      return;
    case 'Tab':
      // Close and hand focus back to the trigger without preventing the
      // default, so Tab / Shift+Tab continue from the trigger.
      event.stopPropagation();
      closeMenu(owner, { returnFocus: true });
      return;
    default:
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        handled();
        typeahead(menu, event.key);
      }
  }
}

function typeahead(menu: OpenMenu, char: string): void {
  if (menu.typeaheadTimer) clearTimeout(menu.typeaheadTimer);
  menu.typeahead += char.toLowerCase();
  menu.typeaheadTimer = setTimeout(() => {
    menu.typeahead = '';
    menu.typeaheadTimer = null;
  }, TYPEAHEAD_RESET_MS);

  const options = optionsOf(menu.control);
  const query = menu.typeahead;
  // A fresh single character searches from the next option, so repeating a
  // letter cycles through options starting with it.
  const start = query.length === 1 ? menu.activeIndex + 1 : menu.activeIndex;
  for (let step = 0; step < options.length; step++) {
    const index = (start + step) % options.length;
    if (options[index]?.label.toLowerCase().startsWith(query)) {
      setActive(menu, index, { focus: true });
      return;
    }
  }
}
