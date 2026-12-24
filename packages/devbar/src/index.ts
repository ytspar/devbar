// devbar - Development toolbar and utilities
// Pure vanilla JavaScript - no framework dependencies

// Re-export outline/schema functions direct from sweetlink.
export {
  extractDocumentOutline,
  outlineToMarkdown,
} from '@ytspar/sweetlink/browser/commands/outline';
export {
  extractPageSchema,
  schemaToMarkdown,
} from '@ytspar/sweetlink/browser/commands/schema';
// Early console capture script for injection — re-exported direct from sweetlink.
export { EARLY_CONSOLE_CAPTURE_SCRIPT } from '@ytspar/sweetlink/browser/earlyConsoleCapture';
// Accessibility audit utilities
export {
  type A11yState,
  type AxeResult,
  type AxeViolation,
  getImpactColor,
  getViolationCounts,
  groupViolationsByImpact,
  isAxeLoaded,
  preloadAxe,
  runA11yAudit,
} from './accessibility.js';
// Re-export constants and theme utilities
export {
  BUTTON_COLORS,
  CATEGORY_COLORS,
  DEVBAR_THEME,
  DEVBAR_THEME_LIGHT,
  type DevBarTheme,
  type DevBarThemeInput,
  FONT_MONO,
  generateThemeCSSVars,
  getEffectiveTheme,
  getStoredThemeMode,
  getTheme,
  getThemeColors,
  injectThemeCSS,
  PALETTE,
  STORAGE_KEYS,
  setStoredThemeMode,
  TAILWIND_BREAKPOINTS,
  type TailwindBreakpoint,
  type ThemeColors,
} from './constants.js';
// Debug utilities
export { DebugLogger, normalizeDebugConfig } from './debug.js';
// Main vanilla JS devbar
export {
  destroyGlobalDevBar,
  earlyConsoleCapture,
  GlobalDevBar,
  getGlobalDevBar,
  initGlobalDevBar,
} from './GlobalDevBar.js';
// Lazy loading utilities
export { getHtml2Canvas } from './lazy/index.js';
// Live visual-feedback annotation (DEV-4516)
export {
  type AnnotateOptions,
  activateAnnotateMode,
  buildSelector,
  type DevbarPin,
  type DevbarPinKind,
  registerAnnotateControl,
  submitPin,
  viewportBucket,
} from './modules/annotate.js';
// Network monitoring utilities
export {
  type NetworkEntry,
  NetworkMonitor,
  type NetworkState,
} from './network.js';
// Official plugins
export { type AppVersionPluginOptions, appVersionPlugin } from './plugins/appVersion.js';
export { type GitBranchPluginOptions, gitBranchPlugin } from './plugins/gitBranch.js';
export {
  type ReleaseInfo,
  type ReleaseInfoPluginOptions,
  releaseInfoPlugin,
} from './plugins/releaseInfo.js';
// Configuration presets
export {
  initDebug,
  initFull,
  initMinimal,
  initPerformance,
  initResponsive,
  PRESET_DEBUG,
  PRESET_FULL,
  PRESET_MINIMAL,
  PRESET_PERFORMANCE,
  PRESET_RESPONSIVE,
} from './presets.js';
// Settings management
export {
  ACCENT_COLOR_PRESETS,
  DEFAULT_SETTINGS,
  type DevBarPosition,
  type DevBarSettings,
  getSettingsManager,
  type MetricsVisibility,
  resolveSaveLocation,
  type SaveLocation,
  type SettingsChangeCallback,
} from './settings.js';
// Storage inspection utilities
export {
  type CookieItem,
  deleteCookie,
  deleteLocalStorageItem,
  deleteSessionStorageItem,
  getCookies,
  getLocalStorage,
  getSessionStorage,
  getStorageData,
  type StorageData,
  type StorageItem,
  setLocalStorageItem,
  setSessionStorageItem,
} from './storage.js';
// Re-export types
export type {
  ConsoleLog,
  DebugConfig,
  DevBarControl,
  DevBarControlOption,
  DevBarControlTooltip,
  GlobalDevBarOptions,
  MetaImage,
  MicrodataItem,
  MissingTag,
  OutlineCategory,
  OutlineNode,
  PageSchema,
  SweetlinkCommand,
  ThemeMode,
} from './types.js';
// Logo exports for library branding
export {
  type CreateLogoOptions,
  createDevBarLogo,
  DEVBAR_LOGO_COLORS,
  DEVBAR_LOGO_PATHS,
  DEVBAR_LOGO_SHAPES,
  DEVBAR_LOGO_VIEWBOX,
  getDevBarLogoSvg,
} from './ui/icons.js';
// Re-export utilities for external use
export {
  canvasToDataUrl,
  copyCanvasToClipboard,
  delay,
  formatArg,
  formatArgs,
  prepareForCapture,
} from './utils.js';
