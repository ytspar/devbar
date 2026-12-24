/**
 * devbar Type Definitions
 *
 * Re-exports shared types from @ytspar/sweetlink and defines devbar-specific types.
 *
 * NOTE: We import from the types sub-path to avoid pulling in Node.js-only modules.
 */

// Re-export shared types from sweetlink's types module
export type {
  AxeResult,
  AxeViolation,
  ConsoleLog,
  MetaImage,
  MicrodataItem,
  MissingTag,
  OutlineCategory,
  OutlineNode,
  PageSchema,
  SweetlinkCommand,
} from '@ytspar/sweetlink/types';

// ============================================================================
// devbar Configuration Types
// ============================================================================

/**
 * Theme mode for devbar display
 */
export type ThemeMode = 'dark' | 'light' | 'system';

/**
 * Debug configuration for devbar
 * When true, all debug options are enabled.
 * When an object, specific options can be toggled.
 */
export interface DebugConfig {
  /** Enable debug logging. Default: false */
  enabled: boolean;
  /** Log lifecycle events (init, destroy). Default: true when enabled */
  logLifecycle?: boolean;
  /** Log state changes (collapse, modals). Default: true when enabled */
  logStateChanges?: boolean;
  /** Log WebSocket events (connect, disconnect, messages). Default: true when enabled */
  logWebSocket?: boolean;
  /** Log performance measurements (FCP, LCP, CLS, INP). Default: true when enabled */
  logPerformance?: boolean;
}

/**
 * Options for configuring the GlobalDevBar
 */
export interface GlobalDevBarOptions {
  /** Position of the devbar. Default: 'bottom-left' */
  position?: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right' | 'bottom-center';
  /** Primary accent color (any valid CSS color). Default: '#10b981' (emerald) */
  accentColor?: import('./settings.js').AccentColor;
  /** First-run/reset theme mode when no saved preference exists. Default: 'system' */
  defaultThemeMode?: ThemeMode;
  /** Force a theme mode for host apps that do not support every DevBar theme. */
  themeMode?: ThemeMode;
  /** Which metrics to show. Default: all enabled */
  showMetrics?: {
    breakpoint?: boolean;
    fcp?: boolean;
    lcp?: boolean;
    cls?: boolean;
    inp?: boolean;
    pageSize?: boolean;
  };
  /** Whether to show the screenshot button. Default: true */
  showScreenshot?: boolean;
  /**
   * Live visual-feedback annotation (DEV-4516). Adds an "Annotate" control that
   * lets you pin region comments onto the running page; each pin POSTs to the
   * `el-visual-evidence review-ui --listen` server's feedback endpoint.
   * Default: enabled, endpoint http://localhost:3846/api/feedback.
   */
  annotate?: {
    /** Default: true. Set false to hide the Annotate control. */
    enabled?: boolean;
    /** Override the review-ui feedback endpoint. */
    endpoint?: string;
  };
  /** Whether to show console error/warning badges. Default: true */
  showConsoleBadges?: boolean;
  /** Whether to show tooltips on hover. Default: true */
  showTooltips?: boolean;
  /** Where to save files: 'auto' (detect), 'local' (via Sweetlink), or 'download' (browser). Default: 'auto' */
  saveLocation?: 'auto' | 'local' | 'download';
  /** JPEG quality for screenshots (0–1). Default: 0.65 */
  screenshotQuality?: number;
  /** Size overrides for special layouts (e.g., when other dev bars are present) */
  sizeOverrides?: {
    /** Custom width (CSS value). Default: calc(100vw - 140px) for centered, fit-content otherwise */
    width?: string;
    /** Custom max-width (CSS value). Default: 600px for centered, calc(100vw - 32px) otherwise */
    maxWidth?: string;
    /** Custom min-width (CSS value). Optional */
    minWidth?: string;
  };
  /** Sweetlink connection overrides for non-standard local routing. */
  sweetlink?: {
    /** Internal app port. Useful when a proxy such as Portless hides the real port. */
    appPort?: number;
    /** Sweetlink WebSocket port. Overrides the default appPort + 6223 calculation. */
    wsPort?: number;
    /** Full Sweetlink WebSocket URL. Takes precedence over wsPort. */
    wsUrl?: string;
    /** Same-origin WebSocket path exposed by framework integrations. */
    wsPath?: string;
    /**
     * Whether to automatically attempt the WebSocket connection to the
     * Sweetlink CLI on startup. Default: true.
     *
     * Set to false in projects that load DevBar but don't run the Sweetlink
     * CLI — this silences the `WebSocket connection to 'ws://...' failed:
     * ECONNREFUSED` noise the browser logs on every page load. The user can
     * still opt in at runtime by calling `globalDevBar.connectWebSocket()`.
     */
    autoConnect?: boolean;
    /**
     * Whether to honor the `exec-js` command — remote JavaScript execution in
     * the page's origin — from the Sweetlink WebSocket. **Default: false (DEV-4521).**
     *
     * The WebSocket has no origin/auth model, so `exec-js` is otherwise an
     * unauthenticated RCE: any local process, or any web page that can reach
     * `ws://localhost:<port>` (WebSocket connections are not gated by
     * same-origin policy), could execute arbitrary code in this page. With this
     * off (the default) `exec-js` and arbitrary `query-dom` property reflection
     * are refused; the daemon's screenshot/recording/outline/schema/a11y
     * features are unaffected. Enable ONLY when you trust everything that can
     * reach the Sweetlink port (e.g. a single-user local dev box).
     */
    allowRemoteExec?: boolean;
  };
  /** Enable debug logging. Pass true for all options, or an object for specific options. */
  debug?: boolean | DebugConfig;
}

export type DevBarControlTooltip = string | (() => string | null | undefined);

/**
 * Custom control that can be registered by host applications
 */
/** One choice in a picker control's menu. */
export interface DevBarControlOption {
  /** Value passed to `onSelect` and compared with the control's `value`. */
  value: string;
  /** Text shown for the option in the menu. */
  label: string;
  /** Optional secondary text (a date, a short note) shown beside the label. */
  detail?: string;
}

export interface DevBarControl {
  id: string;
  /**
   * Button text. For a picker control (one with `options`) this is the
   * trigger text; hosts usually include the current choice, e.g.
   * `Pricing: Ours`, and re-register the control when it changes.
   */
  label: string;
  /**
   * Optional hover tooltip text. Newlines render as separate tooltip rows.
   * Use this for compact metadata such as release notes, commit IDs, or
   * environment details that should not permanently occupy toolbar space.
   */
  tooltip?: DevBarControlTooltip;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  variant?: 'default' | 'warning' | 'info';
  group?: string;
  /**
   * Turns the control into a picker: the devbar renders a trigger button that
   * opens a menu of these options, anchored to the trigger and drawn by the
   * devbar itself. Options are rendered synchronously from this list, so
   * provide them up front. `onClick` is ignored for picker controls.
   */
  options?: readonly DevBarControlOption[];
  /** The currently selected option's `value` (picker controls). */
  value?: string;
  /**
   * Called with the chosen option's `value` when the user picks an option
   * other than the current `value`. Apply the change in place (no reload)
   * and re-register the control with the new `value` and `label`.
   */
  onSelect?: (value: string) => void;
  /** Accessible name for the picker's menu. Defaults to `label`. */
  menuLabel?: string;
}
