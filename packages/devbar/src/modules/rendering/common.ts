/**
 * Common helpers shared across rendering sub-modules.
 */

import { BUTTON_COLORS, CSS_COLORS, withAlpha } from '../../constants.js';
import type { DevBarControl } from '../../types.js';
import { attachTextTooltip } from '../tooltips.js';
import type { DevBarState, PositionStyle } from '../types.js';
import { isControlMenuOpen, isPickerControl, wirePickerTrigger } from './controlMenu.js';

/**
 * Position styles shared by both `compact` and `expanded` renderers. Both
 * use the same anchor points so a switch between modes does not jump the
 * toolbar to a different corner.
 */
export const TOOLBAR_POSITIONS: Record<string, PositionStyle> = {
  'bottom-left': { bottom: '20px', left: '80px' },
  'bottom-right': { bottom: '20px', right: '16px' },
  'top-left': { top: '20px', left: '80px' },
  'top-right': { top: '20px', right: '16px' },
  'bottom-center': { bottom: '12px', left: '50%', transform: 'translateX(-50%)' },
};

/**
 * Capture the center of an element's bounding rect as a dot position.
 * Used to animate the collapsed circle to the same spot as the connection dot.
 */
export function captureDotPosition(state: DevBarState, element: Element): void {
  const rect = element.getBoundingClientRect();
  state.lastDotPosition = {
    left: rect.left + rect.width / 2,
    top: rect.top + rect.height / 2,
    bottom: window.innerHeight - (rect.top + rect.height / 2),
  };
}

/**
 * Create the connection indicator (outer wrapper + inner colored dot).
 * The caller is responsible for attaching tooltip and click handlers, since
 * those differ between compact and expanded modes.
 */
export function createConnectionIndicator(state: DevBarState): HTMLSpanElement {
  const connIndicator = document.createElement('span');
  connIndicator.className = 'devbar-clickable';
  Object.assign(connIndicator.style, {
    width: '12px',
    height: '12px',
    borderRadius: '50%',
    backgroundColor: 'transparent',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    flexShrink: '0',
  });

  const connDot = document.createElement('span');
  connDot.className = 'devbar-conn-dot';
  Object.assign(connDot.style, {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    backgroundColor: state.sweetlinkConnected ? CSS_COLORS.primary : CSS_COLORS.textMuted,
    boxShadow: state.sweetlinkConnected ? `0 0 6px ${CSS_COLORS.primary}` : 'none',
    transition: 'all 300ms',
  });
  connIndicator.appendChild(connDot);

  return connIndicator;
}

/** Prevents re-entrant render calls during rapid clicks */
export let renderGuard = false;

export function setRenderGuard(value: boolean): void {
  renderGuard = value;
}

/** Remove all child nodes from an element. */
export function clearChildren(el: HTMLElement): void {
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

/**
 * Resolve the color for a custom control based on its variant.
 */
export function getControlColor(variant: string | undefined, accentColor: string): string {
  if (variant === 'warning') return BUTTON_COLORS.warning;
  if (variant === 'info') return BUTTON_COLORS.info;
  return accentColor;
}

function resolveControlTooltip(control: DevBarControl): string {
  if (typeof control.tooltip === 'function') {
    return control.tooltip() ?? '';
  }

  return control.tooltip ?? '';
}

/**
 * Create a single custom control element: a button, a non-interactive badge,
 * or (when the control has `options`) a picker trigger that opens a menu.
 */
export function createControlElement(
  control: DevBarControl,
  accentColor: string,
  state?: DevBarState
): HTMLElement {
  const color = getControlColor(control.variant, accentColor);
  const isPicker = isPickerControl(control);
  const isActive = control.active ?? false;
  const isDisabled = (control.disabled ?? false) || (isPicker && control.options?.length === 0);
  const isInteractive = isPicker || !!control.onClick;
  const hasTooltip = !!control.tooltip;

  const el = document.createElement(isInteractive ? 'button' : 'span');
  el.className = isInteractive
    ? 'devbar-custom-control'
    : 'devbar-custom-control devbar-custom-badge';
  if (isInteractive) (el as HTMLButtonElement).type = 'button';

  Object.assign(el.style, {
    padding: '4px 10px',
    boxSizing: 'border-box',
    minWidth: '0',
    maxWidth: 'min(16rem, 100%)',
    backgroundColor: isActive ? withAlpha(color, 20) : 'transparent',
    border: `1px solid ${isActive ? color : withAlpha(color, 38)}`,
    borderRadius: '6px',
    color: isActive ? color : withAlpha(color, 60),
    fontSize: '0.625rem',
    lineHeight: '1.2',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    cursor: isInteractive
      ? isDisabled
        ? 'not-allowed'
        : 'pointer'
      : hasTooltip
        ? 'help'
        : 'default',
    opacity: isDisabled ? '0.5' : '1',
    transition: isInteractive ? 'all 150ms' : 'none',
  });

  if (isPicker) {
    // Label truncates; the chevron added by wirePickerTrigger stays visible.
    Object.assign(el.style, { display: 'inline-flex', alignItems: 'center', gap: '4px' });
    const labelEl = document.createElement('span');
    labelEl.className = 'devbar-menu-trigger-label';
    Object.assign(labelEl.style, { overflow: 'hidden', textOverflow: 'ellipsis', minWidth: '0' });
    labelEl.textContent = control.label;
    el.appendChild(labelEl);
  } else {
    el.textContent = control.label;
  }

  const onEnter = () => {
    el.style.backgroundColor = withAlpha(color, 13);
    el.style.borderColor = color;
    el.style.color = color;
  };
  const onLeave = () => {
    el.style.backgroundColor = isActive ? withAlpha(color, 20) : 'transparent';
    el.style.borderColor = isActive ? color : withAlpha(color, 38);
    el.style.color = isActive ? color : withAlpha(color, 60);
  };

  if (isPicker) {
    wirePickerTrigger(el as HTMLButtonElement, control, accentColor, state);
  } else if (isInteractive) {
    (el as HTMLButtonElement).disabled = isDisabled;
    if (!isDisabled) {
      el.onclick = () => control.onClick!();
    }
  }

  if (state && hasTooltip) {
    attachTextTooltip(state, el, () => resolveControlTooltip(control), {
      onEnter: isInteractive && !isDisabled ? onEnter : undefined,
      onLeave: isInteractive && !isDisabled ? onLeave : undefined,
    });
    if (isPicker) {
      // The hover tooltip opens where the menu does; hold it while open.
      const showTooltip = el.onmouseenter;
      el.onmouseenter = (event) => {
        if (isControlMenuOpen(state, control.id)) return;
        showTooltip?.call(el, event);
      };
    }
  } else if (isInteractive && !isDisabled) {
    el.onmouseenter = onEnter;
    el.onmouseleave = onLeave;
  }

  return el;
}
