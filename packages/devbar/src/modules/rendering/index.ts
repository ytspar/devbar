/**
 * Rendering: renderCollapsed, renderCompact, renderExpanded, renderOverlays,
 * console popups, modals, settings popover, and all DOM-creation UI code.
 *
 * Extracted from GlobalDevBar to reduce file size.
 * Split into sub-modules for maintainability; this barrel re-exports the
 * public `render` function so external import paths remain unchanged.
 */

import type { ConsoleCapture } from '@ytspar/sweetlink/browser/consoleCapture';
import type { DevBarControl } from '../../types.js';
import { clearAllTooltips } from '../tooltips.js';
import { closeAllModals, type DevBarState } from '../types.js';
import { renderCollapsed } from './collapsed.js';
import { renderGuard, setRenderGuard } from './common.js';
import { renderCompact } from './compact.js';
import { renderConsolePopup } from './console.js';
import {
  focusedPickerTriggerId,
  reconcileControlMenu,
  restorePickerTriggerFocus,
} from './controlMenu.js';
import { renderExpanded } from './expanded.js';
import {
  renderA11yModal,
  renderDesignReviewConfirmModal,
  renderOutlineModal,
  renderSchemaModal,
} from './modals.js';
import { renderSettingsPopover } from './settings.js';

function renderOverlays(state: DevBarState, consoleCaptureSingleton: ConsoleCapture): void {
  // Safety: only one overlay at a time. First match wins; close the rest.
  // (Overlay cleanup already performed by render() before calling this.)
  if (state.consoleFilter) {
    const filter = state.consoleFilter;
    closeAllModals(state);
    state.consoleFilter = filter;
    renderConsolePopup(state, consoleCaptureSingleton);
  } else if (state.showOutlineModal) {
    closeAllModals(state);
    state.showOutlineModal = true;
    renderOutlineModal(state);
  } else if (state.showSchemaModal) {
    closeAllModals(state);
    state.showSchemaModal = true;
    renderSchemaModal(state);
  } else if (state.showA11yModal) {
    closeAllModals(state);
    state.showA11yModal = true;
    renderA11yModal(state);
  } else if (state.showDesignReviewConfirm) {
    closeAllModals(state);
    state.showDesignReviewConfirm = true;
    renderDesignReviewConfirmModal(state);
  } else if (state.showSettingsPopover) {
    closeAllModals(state);
    state.showSettingsPopover = true;
    renderSettingsPopover(state);
  }
}

/**
 * Main render dispatch - creates container and delegates to appropriate renderer.
 */
export function render(
  state: DevBarState,
  consoleCaptureSingleton: ConsoleCapture,
  customControls: DevBarControl[]
): void {
  if (state.destroyed) return;
  if (typeof document === 'undefined') return;
  if (renderGuard) return;
  setRenderGuard(true);

  // Clear any orphaned tooltips from previous render
  clearAllTooltips(state);

  // Remove existing overlay if any (modals append to body, need explicit cleanup)
  if (state.overlayElement) {
    state.overlayElement.remove();
    state.overlayElement = null;
    document.body.style.overflow = '';
  }

  // Keep keyboard focus on a picker trigger across the rebuild.
  const focusedTrigger = focusedPickerTriggerId();

  // Remove existing container if any
  if (state.container) {
    state.container.remove();
  }

  // Create new container and append immediately so the devbar stays visible
  // even if content or overlay rendering throws
  state.container = document.createElement('div');
  state.container.setAttribute('data-devbar', 'true');
  state.container.setAttribute('role', 'toolbar');
  state.container.setAttribute('aria-label', 'DevBar');
  document.body.appendChild(state.container);

  try {
    if (state.collapsed) {
      renderCollapsed(state);
    } else if (state.compactMode) {
      renderCompact(state, customControls);
    } else {
      renderExpanded(state, customControls);
    }
  } catch (e) {
    console.error('[GlobalDevBar] Render failed:', e);
  }

  try {
    renderOverlays(state, consoleCaptureSingleton);
  } catch (e) {
    console.error('[GlobalDevBar] Overlay render failed:', e);
  }

  // Re-anchor an open picker menu to its re-rendered trigger, or close it
  // when its control is no longer shown.
  reconcileControlMenu(state);
  restorePickerTriggerFocus(focusedTrigger);

  // Lock body scroll while a modal overlay is open
  if (state.overlayElement) {
    document.body.style.overflow = 'hidden';
  }

  setRenderGuard(false);
}
