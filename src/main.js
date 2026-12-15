/**
 * Orange Fuji - Main Process
 * Handles window creation, screen capture, and native dialogs
 */

const { app, BrowserWindow, ipcMain, desktopCapturer, dialog, screen, globalShortcut, nativeImage, clipboard, Menu, Tray, shell, systemPreferences, session } = require('electron');
const { execSync, execFile } = require('child_process');
const path = require('path');
const { pathToFileURL } = require('url');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const https = require('https');
const { tempRecordingPath, convertWebmToMp4, convertMp4ToGif, normalizeCrop } = require('./pro/recording');
const nativeRecorder = require('./pro/native-recorder');
const { createApiBridge } = require('./api-bridge');
let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch (error) {
  console.warn('[orange-fuji][updater] electron-updater unavailable:', error.message);
}

if (process.platform === 'darwin') {
  app.commandLine.appendSwitch('log-level', '3');
}

// The default Electron menu exposes View -> Zoom In/Out, and Chromium persists
// that page zoom per file URL. An accidental Cmd/Ctrl + shortcut would leave the
// capture pill and editor UI permanently oversized across launches, so keep a
// minimal menu without zoom/reload roles and force every window back to 100%.
function configureApplicationMenu() {
  const editSubmenu = [
    { role: 'undo' },
    { role: 'redo' },
    { type: 'separator' },
    { role: 'cut' },
    { role: 'copy' },
    { role: 'paste' },
    { role: 'pasteAndMatchStyle' },
    { role: 'delete' },
    { role: 'selectAll' },
  ];
  const template = [];
  if (process.platform === 'darwin') {
    template.push({
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    });
  }
  template.push({ label: 'Edit', submenu: editSubmenu });
  template.push({
    label: 'Window',
    submenu: process.platform === 'darwin'
      ? [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }]
      : [{ role: 'minimize' }, { role: 'close' }],
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function lockWindowZoom(webContents) {
  if (!webContents || webContents.isDestroyed()) return;
  try { webContents.setZoomFactor(1); } catch (_) {}
  try {
    const visualZoom = webContents.setVisualZoomLevelLimits(1, 1);
    if (visualZoom && typeof visualZoom.catch === 'function') visualZoom.catch(() => {});
  } catch (_) {}
}

app.on('web-contents-created', (_event, webContents) => {
  lockWindowZoom(webContents);
  webContents.on('dom-ready', () => lockWindowZoom(webContents));
  webContents.on('did-finish-load', () => lockWindowZoom(webContents));
});

let mainWindow = null;
let captureWindows = [];
let captureEscapeShortcutRegistered = false;
let windowPickerWindow = null;
let windowPickerSources = [];
let recordingIndicatorWindows = [];
let recordingSourceSelection = null;
let recordingRegionSelection = null;
let lastRecordingSourceId = null;
let lastRecordingRegion = null;
let recordingDisplayMediaSourceId = null;
let recordingInProgress = false;
let pendingRecordingWindowClose = false;
let allowMainWindowCloseAfterRecordingCleanup = false;
let pendingAppWindowClose = false;
let allowMainWindowCloseAfterRendererCleanup = false;
let cropModePreviousBounds = null;
let cropModeBoundsLocked = false;
let quitRequested = false;
let tray = null;
let trayMenuWindow = null;
let trayMenuHiddenAt = 0;
let trayMenuShowTimer = null;
let trayMenuPending = false;
let trayMenuIpcRegistered = false;
let desktopIconsHidden = false;
let desktopIconsVisibleBeforeRecording = true;
let preferencesWindow = null;
let licenseWindow = null;
let aboutWindow = null;
let previewToastWindow = null;
let pendingPreviewToastPayload = null;
let mainWindowMode = 'toolbar';
let lastEditorBounds = null;
let lastToolbarBounds = null;
let updateCheckInProgress = false;
let pendingCaptureReturnMode = null;
let apiBridge = null;
let apiBridgeInfo = null;

const TOOLBAR_WINDOW_SIZE = { width: 260, height: 110 };
const TOOLBAR_MIN_SIZE = { width: 200, height: 110 };
const EDITOR_DEFAULT_SIZE = { width: 1200, height: 800 };
const EDITOR_MIN_SIZE = { width: 900, height: 600 };

const SETTINGS_FILE = 'settings.json';
const PRODUCT_NAME = 'Orange Fuji';
const TRIAL_DAYS = 30;
const LICENSE_CHECK_INTERVAL_DAYS = 7;
const USAGE_PING_INTERVAL_HOURS = 24;
const licenseConfig = require('./license-config');
const BUY_LICENSE_URL = licenseConfig.buyLicenseUrl;
const LICENSE_API_BASE_URL = licenseConfig.licenseApiBaseUrl;
const SUPABASE_PUBLISHABLE_KEY = licenseConfig.supabasePublishableKey;
// Keep the original userData directory so existing settings survive the rename.
const LEGACY_USER_DATA_NAME = 'pico';
const DEFAULT_SETTINGS = {
  defaultSavePath: '',
  hideDesktopIcons: true,
  captureOrangeFuji: false,
  trialStartedAt: '',
  deviceId: '',
  licenseEmail: '',
  licenseStatus: '',
  licenseActivationId: '',
  licenseLastValidatedAt: '',
  licenseKey: '',
  licensePurchasedAt: '',
  licenseDevicesTotal: 2,
  licenseDevicesUsed: 0,
  screenPermissionPromptedAt: '',
  telemetryEnabled: true,
  lastHeartbeatAt: '',
  apiEnabled: false,
  apiToken: '',
};
const updateState = {
  status: 'idle',
  supported: false,
  currentVersion: '',
  availableVersion: '',
  message: 'Up to date',
  progress: null,
  error: '',
};

function applyLegacyUserDataPath() {
  try {
    app.setName(PRODUCT_NAME);
    app.setPath('userData', path.join(app.getPath('appData'), LEGACY_USER_DATA_NAME));
  } catch (error) {
    console.error('[orange-fuji] failed to set legacy user data path:', error.message);
  }
}

function settingsPath() {
  return path.join(app.getPath('userData'), SETTINGS_FILE);
}

function normalizeSettings(candidate = {}) {
  return {
    defaultSavePath: typeof candidate.defaultSavePath === 'string' ? candidate.defaultSavePath : DEFAULT_SETTINGS.defaultSavePath,
    hideDesktopIcons: typeof candidate.hideDesktopIcons === 'boolean' ? candidate.hideDesktopIcons : DEFAULT_SETTINGS.hideDesktopIcons,
    captureOrangeFuji: typeof candidate.captureOrangeFuji === 'boolean' ? candidate.captureOrangeFuji : DEFAULT_SETTINGS.captureOrangeFuji,
    trialStartedAt: typeof candidate.trialStartedAt === 'string' ? candidate.trialStartedAt : DEFAULT_SETTINGS.trialStartedAt,
    deviceId: typeof candidate.deviceId === 'string' ? candidate.deviceId : DEFAULT_SETTINGS.deviceId,
    licenseEmail: typeof candidate.licenseEmail === 'string' ? candidate.licenseEmail : DEFAULT_SETTINGS.licenseEmail,
    licenseStatus: typeof candidate.licenseStatus === 'string' ? candidate.licenseStatus : DEFAULT_SETTINGS.licenseStatus,
    licenseActivationId: typeof candidate.licenseActivationId === 'string' ? candidate.licenseActivationId : DEFAULT_SETTINGS.licenseActivationId,
    licenseLastValidatedAt: typeof candidate.licenseLastValidatedAt === 'string' ? candidate.licenseLastValidatedAt : DEFAULT_SETTINGS.licenseLastValidatedAt,
    licenseKey: typeof candidate.licenseKey === 'string' ? candidate.licenseKey : DEFAULT_SETTINGS.licenseKey,
    licensePurchasedAt: typeof candidate.licensePurchasedAt === 'string' ? candidate.licensePurchasedAt : DEFAULT_SETTINGS.licensePurchasedAt,
    licenseDevicesTotal: typeof candidate.licenseDevicesTotal === 'number' ? candidate.licenseDevicesTotal : DEFAULT_SETTINGS.licenseDevicesTotal,
    licenseDevicesUsed: typeof candidate.licenseDevicesUsed === 'number' ? candidate.licenseDevicesUsed : DEFAULT_SETTINGS.licenseDevicesUsed,
    screenPermissionPromptedAt: typeof candidate.screenPermissionPromptedAt === 'string' ? candidate.screenPermissionPromptedAt : DEFAULT_SETTINGS.screenPermissionPromptedAt,
    telemetryEnabled: typeof candidate.telemetryEnabled === 'boolean' ? candidate.telemetryEnabled : DEFAULT_SETTINGS.telemetryEnabled,
    lastHeartbeatAt: typeof candidate.lastHeartbeatAt === 'string' ? candidate.lastHeartbeatAt : DEFAULT_SETTINGS.lastHeartbeatAt,
    apiEnabled: typeof candidate.apiEnabled === 'boolean' ? candidate.apiEnabled : DEFAULT_SETTINGS.apiEnabled,
    apiToken: typeof candidate.apiToken === 'string' ? candidate.apiToken : DEFAULT_SETTINGS.apiToken,
  };
}

function readSettings() {
  try {
    if (!fs.existsSync(settingsPath())) return { ...DEFAULT_SETTINGS };
    const rawSettings = JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
    const settings = normalizeSettings(rawSettings);
    return settings;
  } catch (error) {
    console.error('[orange-fuji] failed to read settings:', error.message);
    return { ...DEFAULT_SETTINGS };
  }
}

function writeSettings(nextSettings = {}) {
  const settings = normalizeSettings({ ...readSettings(), ...nextSettings });
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2));
  return settings;
}

function nowIso() {
  return new Date().toISOString();
}

function addDays(date, days) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

function parseDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function ensureLocalLicenseSettings() {
  const settings = readSettings();
  const next = {};
  if (!settings.trialStartedAt) next.trialStartedAt = nowIso();
  if (!settings.deviceId) next.deviceId = crypto.randomUUID();
  return Object.keys(next).length ? writeSettings(next) : settings;
}

function trialStateFromSettings(settings) {
  const startedAt = parseDate(settings.trialStartedAt) || new Date();
  const expiresAt = addDays(startedAt, TRIAL_DAYS);
  const now = new Date();
  const remainingMs = expiresAt.getTime() - now.getTime();
  return {
    startedAt: startedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    daysRemaining: Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000))),
    expired: remainingMs <= 0,
  };
}

function shouldValidateLicense(settings) {
  if (settings.licenseStatus !== 'active' || !settings.licenseEmail) return false;
  // Legacy activations from before devices tracking have devicesUsed=0 but are
  // already licensed — force a revalidation to fetch the real count and fix
  // the "2 of 2 available" display when 1 device is already in use.
  if (settings.licenseDevicesUsed === 0) return true;
  const lastValidatedAt = parseDate(settings.licenseLastValidatedAt);
  if (!lastValidatedAt) return true;
  return Date.now() - lastValidatedAt.getTime() >= LICENSE_CHECK_INTERVAL_DAYS * 24 * 60 * 60 * 1000;
}

async function callLicenseApi(endpoint, payload) {
  const { statusCode, data } = await postJson(`${LICENSE_API_BASE_URL}/${endpoint}`, payload);
  if (statusCode < 200 || statusCode >= 300 || data.ok === false) {
    const error = new Error(data.error || `license_${endpoint}_failed`);
    error.status = statusCode;
    throw error;
  }
  return data;
}

function postJson(url, payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const request = https.request(url, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(body),
      },
    }, (response) => {
      let raw = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { raw += chunk; });
      response.on('end', () => {
        let data = {};
        try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}
        resolve({ statusCode: response.statusCode || 0, data });
      });
    });
    request.on('error', reject);
    request.write(body);
    request.end();
  });
}

async function validateLicenseIfNeeded(settings) {
  if (!shouldValidateLicense(settings)) return settings;
  try {
    const result = await callLicenseApi('validate-license', {
      email: settings.licenseEmail,
      deviceId: settings.deviceId,
      appVersion: app.getVersion(),
    });
    return writeSettings({
      licenseStatus: result.status || 'active',
      licenseActivationId: result.activationId || settings.licenseActivationId,
      licenseLastValidatedAt: result.validatedAt || nowIso(),
      licenseKey: result.licenseId || settings.licenseKey || settings.licenseActivationId || '',
      licensePurchasedAt: result.activatedAt || settings.licensePurchasedAt || '',
      licenseDevicesTotal: result.devicesTotal ?? result.maxActivations ?? settings.licenseDevicesTotal,
      licenseDevicesUsed: result.devicesUsed ?? result.activeDevices ?? (settings.licenseDevicesUsed || 1),
    });
  } catch (error) {
    console.error('[orange-fuji][license] validation failed:', error.message);
    return settings;
  }
}

async function sendUsagePingIfNeeded(settings) {
  if (settings.telemetryEnabled === false) return settings;
  const lastPing = parseDate(settings.lastHeartbeatAt);
  if (lastPing && Date.now() - lastPing.getTime() < USAGE_PING_INTERVAL_HOURS * 60 * 60 * 1000) return settings;
  try {
    const { statusCode, data } = await postJson(`${LICENSE_API_BASE_URL}/usage-ping`, {
      deviceId: settings.deviceId,
      appVersion: app.getVersion(),
      platform: process.platform,
      osVersion: os.release(),
    });
    if (statusCode >= 200 && statusCode < 300 && data && data.ok !== false) {
      return writeSettings({ lastHeartbeatAt: data.receivedAt || nowIso() });
    }
  } catch (error) {
    console.error('[orange-fuji][telemetry] ping failed:', error.message);
  }
  return settings;
}

async function maybeSendUsagePing() {
  try {
    const settings = ensureLocalLicenseSettings();
    await sendUsagePingIfNeeded(settings);
  } catch (error) {
    console.error('[orange-fuji][telemetry] unexpected error:', error.message);
  }
}

async function getLicenseState() {
  let settings = ensureLocalLicenseSettings();
  settings = await validateLicenseIfNeeded(settings);
  const trial = trialStateFromSettings(settings);
  const licensed = settings.licenseStatus === 'active';
  return {
    trial,
    licensed,
    email: settings.licenseEmail,
    status: licensed ? 'licensed' : (trial.expired ? 'trial-expired' : 'trial-active'),
    buyUrl: BUY_LICENSE_URL,
    checkIntervalDays: LICENSE_CHECK_INTERVAL_DAYS,
    licenseKey: settings.licenseKey || settings.licenseActivationId || '',
    purchasedAt: settings.licensePurchasedAt || '',
    devicesTotal: settings.licenseDevicesTotal,
    devicesUsed: settings.licenseDevicesUsed,
  };
}

async function activateLicense(email) {
  const settings = ensureLocalLicenseSettings();
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) throw new Error('Email is required.');

  let result;
  try {
    result = await callLicenseApi('activate-license', {
      email: normalizedEmail,
      deviceId: settings.deviceId,
      appVersion: app.getVersion(),
    });
  } catch (error) {
    throw new Error(readableLicenseError(error.message));
  }

  writeSettings({
    licenseEmail: normalizedEmail,
    licenseStatus: result.status || 'active',
    licenseActivationId: result.activationId || settings.deviceId,
    licenseLastValidatedAt: result.validatedAt || nowIso(),
    licenseKey: result.licenseId || result.activationId || '',
    licensePurchasedAt: result.activatedAt || '',
    licenseDevicesTotal: result.devicesTotal ?? result.maxActivations ?? 2,
    // If activation succeeded, at least this device is active — avoid stale "2 of 2"
    // when the API response omits the count (legacy payload / network race).
    licenseDevicesUsed: result.devicesUsed ?? result.activeDevices ?? 1,
  });

  return getLicenseState();
}

function readableLicenseError(message = '') {
  if (message.includes('license_not_found')) {
    return 'We could not find a license for this email. Use the same email you entered at checkout, or buy a license first.';
  }
  if (message.includes('activation_limit_reached')) {
    return 'This license is already active on 2 devices.';
  }
  if (message.includes('email_required')) {
    return 'Enter the email you used at checkout.';
  }
  return message || 'Activation failed. Please try again.';
}

async function deactivateLicense() {
  const settings = ensureLocalLicenseSettings();
  if (settings.licenseStatus !== 'active' || !settings.licenseEmail) {
    throw new Error('No active license to deactivate.');
  }
  try {
    await callLicenseApi('deactivate-license', {
      email: settings.licenseEmail,
      activationId: settings.licenseActivationId,
      deviceId: settings.deviceId,
    });
  } catch (error) {
    console.error('[orange-fuji][license] deactivation API error:', error.message);
  }
  writeSettings({
    licenseStatus: '',
    licenseActivationId: '',
    licenseLastValidatedAt: '',
    licenseKey: '',
    licensePurchasedAt: '',
    licenseDevicesUsed: 0,
  });
  return getLicenseState();
}

async function hasUsageEntitlement() {
  const state = await getLicenseState();
  return state.licensed || !state.trial.expired;
}

async function requireLicense() {
  const state = await getLicenseState();
  if (state.licensed || !state.trial.expired) return true;
  openLicenseWindow();
  return false;
}

function configuredDefaultSaveDirectory() {
  const settings = readSettings();
  if (!settings.defaultSavePath) return '';
  try {
    if (fs.statSync(settings.defaultSavePath).isDirectory()) return settings.defaultSavePath;
  } catch (_) {
    return '';
  }
  return '';
}

function defaultSaveDirectory(fallbackName) {
  return configuredDefaultSaveDirectory() || app.getPath(fallbackName);
}

function defaultSavePath(fallbackName, filename) {
  return path.join(defaultSaveDirectory(fallbackName), filename);
}

function uniqueSavePath(directory, filename) {
  const parsed = path.parse(filename);
  let candidate = path.join(directory, filename);
  let suffix = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(directory, `${parsed.name}-${suffix}${parsed.ext}`);
    suffix += 1;
  }
  return candidate;
}

function configuredDefaultSavePath(filename) {
  const directory = configuredDefaultSaveDirectory();
  if (!directory) return '';
  return uniqueSavePath(directory, filename);
}

function dataUrlToImageBuffer(dataUrl) {
  const base64Data = String(dataUrl || '').replace(/^data:image\/\w+;base64,/, '');
  return Buffer.from(base64Data, 'base64');
}

function autoSaveCaptureDataUrl(dataUrl, captureMode = 'screenshot', timestamp = Date.now(), suffix = '') {
  try {
    const outputPath = configuredDefaultSavePath(`orange-fuji-${captureMode}-${timestamp}${suffix}.png`);
    if (!outputPath) return '';
    fs.writeFileSync(outputPath, dataUrlToImageBuffer(dataUrl));
    return outputPath;
  } catch (error) {
    console.error('[orange-fuji][capture] failed to save capture automatically:', error.message);
    return '';
  }
}

function autoSaveCaptureData(captureData, captureMode = 'screenshot') {
  if (!configuredDefaultSaveDirectory() || !captureData) return [];
  const timestamp = Date.now();
  if (captureData.type === 'single') {
    return [autoSaveCaptureDataUrl(captureData.dataUrl, captureMode, timestamp)].filter(Boolean);
  }
  const orderedScreens = [...(captureData.screens || [])].sort((a, b) => {
    if (a.bounds.y !== b.bounds.y) return a.bounds.y - b.bounds.y;
    return a.bounds.x - b.bounds.x;
  });
  return orderedScreens
    .map((screenData, index) => autoSaveCaptureDataUrl(screenData.dataUrl, captureMode, timestamp, `-${index + 1}`))
    .filter(Boolean);
}

// ── Capture history ─────────────────────────────────────────────────────────

const CAPTURE_HISTORY_LIMIT = 30;
const CAPTURE_HISTORY_DIRNAME = 'capture-history';
const CAPTURE_HISTORY_INDEX = 'index.json';
const CAPTURE_HISTORY_VISIBLE = 5;

function captureHistoryDirectory() {
  return path.join(app.getPath('userData'), CAPTURE_HISTORY_DIRNAME);
}

function captureHistoryIndexPath() {
  return path.join(captureHistoryDirectory(), CAPTURE_HISTORY_INDEX);
}

function readCaptureHistory() {
  try {
    const raw = JSON.parse(fs.readFileSync(captureHistoryIndexPath(), 'utf8'));
    const entries = Array.isArray(raw?.entries) ? raw.entries : [];
    return entries.filter((entry) => entry && entry.id && entry.file && entry.thumb);
  } catch (_) {
    return [];
  }
}

function writeCaptureHistory(entries) {
  fs.mkdirSync(captureHistoryDirectory(), { recursive: true });
  fs.writeFileSync(captureHistoryIndexPath(), JSON.stringify({ entries }, null, 2));
}

function removeCaptureHistoryFiles(entry) {
  if (!entry) return;
  for (const key of ['file', 'thumb']) {
    if (!entry[key]) continue;
    try { fs.rmSync(path.join(captureHistoryDirectory(), entry[key]), { force: true }); } catch (_) {}
  }
}

function historyEntryDataUrl(entry, key = 'thumb') {
  if (!entry?.[key]) return '';
  try {
    return readImageFileAsDataUrl(path.join(captureHistoryDirectory(), entry[key]));
  } catch (_) {
    return '';
  }
}

function recordCaptureHistory(payload, captureMode = 'region') {
  const dataUrls = [];
  if (typeof payload === 'string') {
    dataUrls.push(payload);
  } else if (payload?.type === 'single' && payload.dataUrl) {
    dataUrls.push(payload.dataUrl);
  } else if (Array.isArray(payload?.screens)) {
    const ordered = [...payload.screens].sort((a, b) => {
      if (a.bounds?.y !== b.bounds?.y) return (a.bounds?.y || 0) - (b.bounds?.y || 0);
      return (a.bounds?.x || 0) - (b.bounds?.x || 0);
    });
    for (const screenData of ordered) {
      if (screenData?.dataUrl) dataUrls.push(screenData.dataUrl);
    }
  }
  if (!dataUrls.length) return [];

  const entries = readCaptureHistory();
  const created = [];
  dataUrls.forEach((dataUrl, index) => {
    try {
      const image = nativeImage.createFromDataURL(dataUrl);
      if (image.isEmpty()) return;
      const size = image.getSize();
      const id = `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`;
      const file = `capture-${id}.png`;
      const thumb = `capture-${id}-thumb.png`;
      fs.mkdirSync(captureHistoryDirectory(), { recursive: true });
      fs.writeFileSync(path.join(captureHistoryDirectory(), file), image.toPNG());
      const maxThumbWidth = 520;
      const thumbImage = size.width > maxThumbWidth
        ? image.resize({ width: maxThumbWidth, quality: 'good' })
        : image;
      fs.writeFileSync(path.join(captureHistoryDirectory(), thumb), thumbImage.toPNG());
      const entry = {
        id,
        mode: captureMode,
        createdAt: Date.now(),
        file,
        thumb,
        width: size.width,
        height: size.height,
      };
      entries.unshift(entry);
      created.push(entry);
    } catch (error) {
      console.error('[orange-fuji][history] failed to record capture:', error.message);
    }
  });

  while (entries.length > CAPTURE_HISTORY_LIMIT) {
    removeCaptureHistoryFiles(entries.pop());
  }
  writeCaptureHistory(entries);

  if (trayMenuWindow && !trayMenuWindow.isDestroyed()) {
    trayMenuWindow.webContents.send('tray-menu-refresh', trayMenuData());
  }
  return created;
}

function captureHistoryForDisplay() {
  const entries = readCaptureHistory();
  const items = [];
  for (const entry of entries.slice(0, CAPTURE_HISTORY_VISIBLE)) {
    const thumb = historyEntryDataUrl(entry, 'thumb');
    if (!thumb) continue;
    items.push({ id: entry.id, mode: entry.mode, createdAt: entry.createdAt, thumb });
  }
  return { total: entries.length, items };
}

function clearCaptureHistory() {
  try {
    fs.rmSync(captureHistoryDirectory(), { recursive: true, force: true });
  } catch (error) {
    console.error('[orange-fuji][history] failed to clear history:', error.message);
  }
  if (trayMenuWindow && !trayMenuWindow.isDestroyed()) {
    trayMenuWindow.webContents.send('tray-menu-refresh', trayMenuData());
  }
}

function openCaptureHistoryEntry(id) {
  const entry = readCaptureHistory().find((item) => item.id === id);
  if (!entry) return false;
  const filePath = path.join(captureHistoryDirectory(), entry.file);
  if (!fs.existsSync(filePath)) {
    removeCaptureHistoryFiles(entry);
    return false;
  }
  const dataUrl = readImageFileAsDataUrl(filePath);
  const wasMissing = !mainWindow || mainWindow.isDestroyed();
  if (wasMissing) createMainWindow();
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const deliver = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    applyEditorWindowMode({ show: true, fromCapture: true });
    mainWindow.webContents.send('load-capture', {
      dataUrl,
      captureMode: entry.mode,
      source: 'history',
    });
  };
  if (wasMissing || mainWindow.webContents.isLoading()) {
    mainWindow.once('ready-to-show', deliver);
  } else {
    deliver();
  }
  return true;
}

function sourceTypesForRecordingSourceId(sourceId) {
  const sourceIdStr = String(sourceId || '');
  if (sourceIdStr.startsWith('window:')) return ['window', 'screen'];
  if (sourceIdStr.startsWith('screen:')) return ['screen', 'window'];
  return ['screen', 'window'];
}

async function findDesktopCapturerSource(sourceId) {
  if (!sourceId) return null;
  const sources = await desktopCapturer.getSources({
    types: sourceTypesForRecordingSourceId(sourceId),
    thumbnailSize: { width: 0, height: 0 },
    fetchWindowIcons: false,
  });
  return sources.find((source) => String(source.id) === String(sourceId)) || null;
}

function setupRecordingDisplayMediaHandler() {
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      const requestedSourceId = recordingDisplayMediaSourceId || lastRecordingSourceId;
      const source = await findDesktopCapturerSource(requestedSourceId);
      if (!source) {
        console.error('[orange-fuji][recording] display media source unavailable:', requestedSourceId);
        callback({});
        return;
      }

      const streams = { video: source };
      if (request.audioRequested && process.platform === 'win32') streams.audio = 'loopback';
      callback(streams);
    } catch (error) {
      console.error('[orange-fuji][recording] display media handler failed:', error.message);
      callback({});
    }
  }, { useSystemPicker: false });
}

function getAppWebPreferences() {
  return {
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
  };
}

function cloneUpdateState() {
  return {
    ...updateState,
    currentVersion: app.getVersion(),
  };
}

function isUpdaterSupported() {
  if (!autoUpdater || !app.isPackaged) return false;
  if (process.platform === 'win32') return false;
  return process.platform === 'darwin' || process.platform === 'linux';
}

function isMissingUpdateMetadataError(error) {
  const message = String(error?.message || error || '').toLowerCase();
  return (
    message.includes('404') &&
    (
      message.includes('latest-mac.yml') ||
      message.includes('latest.yml') ||
      message.includes('latest-linux.yml') ||
      message.includes('app-update.yml')
    )
  );
}

function updateCheckFailureState(error, message = 'Update check failed.') {
  if (isMissingUpdateMetadataError(error)) {
    console.warn('[orange-fuji][updater] update metadata unavailable:', error?.message || error);
    return {
      status: 'error',
      availableVersion: '',
      message: 'Update metadata unavailable.',
      error: 'Update metadata unavailable.',
      progress: null,
    };
  }

  const detail = error?.message || String(error || '');
  console.error('[orange-fuji][updater]', message, detail);
  return {
    status: 'error',
    message: `${message} ${detail}`,
    error: `${message} ${detail}`,
    progress: null,
  };
}

function setUpdateState(nextState = {}) {
  const hasExplicitError = Object.prototype.hasOwnProperty.call(nextState, 'error');
  const normalizedState = {
    ...nextState,
    ...(!hasExplicitError && nextState.status !== 'error' ? { error: '' } : {}),
  };
  Object.assign(updateState, normalizedState, {
    supported: isUpdaterSupported(),
    currentVersion: app.getVersion(),
  });
  if (nextState.status !== 'downloading') updateState.progress = nextState.progress ?? updateState.progress;
  const payload = cloneUpdateState();
  for (const win of [mainWindow, preferencesWindow, aboutWindow]) {
    if (win && !win.isDestroyed()) win.webContents.send('app-update-state', payload);
  }
  return payload;
}

function setupAutoUpdater() {
  setUpdateState({
    supported: isUpdaterSupported(),
    status: 'idle',
    message: 'Up to date',
  });
  if (!isUpdaterSupported()) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    setUpdateState({ status: 'checking', message: 'Checking for updates...', error: '', progress: null });
  });
  autoUpdater.on('update-available', (info) => {
    setUpdateState({
      status: 'available',
      availableVersion: info?.version || '',
      message: info?.version ? `Version ${info.version} available` : 'Update available',
      progress: null,
    });
  });
  autoUpdater.on('update-not-available', () => {
    setUpdateState({ status: 'idle', availableVersion: '', message: 'Up to date', progress: null });
  });
  autoUpdater.on('download-progress', (progress) => {
    setUpdateState({
      status: 'downloading',
      message: 'Downloading update...',
      progress: {
        percent: Math.max(0, Math.min(100, Number(progress?.percent) || 0)),
        transferred: Number(progress?.transferred) || 0,
        total: Number(progress?.total) || 0,
      },
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    setUpdateState({
      status: 'downloaded',
      availableVersion: info?.version || updateState.availableVersion,
      message: updateState.availableVersion ? `Version ${updateState.availableVersion} ready` : 'Update ready',
      progress: null,
    });
  });
  autoUpdater.on('error', (error) => {
    setUpdateState(updateCheckFailureState(error));
  });

  setTimeout(() => {
    checkForAppUpdates({ silent: true }).catch((error) => {
      console.error('[orange-fuji][updater] startup check failed:', error.message);
    });
  }, 4000);
}

async function checkForAppUpdates(options = {}) {
  if (!isUpdaterSupported()) {
    return setUpdateState({ status: 'unsupported', message: 'Up to date', progress: null });
  }
  if (updateCheckInProgress) return cloneUpdateState();
  updateCheckInProgress = true;
  try {
    const result = await autoUpdater.checkForUpdates();
    if (!result?.updateInfo && !options.silent) {
      setUpdateState({ status: 'idle', message: 'Up to date', progress: null });
    }
    return cloneUpdateState();
  } catch (error) {
    return setUpdateState(updateCheckFailureState(error));
  } finally {
    updateCheckInProgress = false;
  }
}

async function downloadAppUpdate() {
  if (!isUpdaterSupported()) {
    return setUpdateState({ status: 'unsupported', message: 'Up to date', progress: null });
  }
  if (updateState.status !== 'available') return cloneUpdateState();
  setUpdateState({ status: 'downloading', message: 'Downloading update...', progress: { percent: 0, transferred: 0, total: 0 } });
  try {
    await autoUpdater.downloadUpdate();
    return cloneUpdateState();
  } catch (error) {
    return setUpdateState(updateCheckFailureState(error, 'Update download failed.'));
  }
}

function installDownloadedAppUpdate() {
  if (!isUpdaterSupported()) {
    return setUpdateState({ status: 'unsupported', message: 'Up to date', progress: null });
  }
  if (updateState.status !== 'downloaded') return cloneUpdateState();
  setUpdateState({ status: 'installing', message: 'Installing update...' });
  autoUpdater.quitAndInstall(false, true);
  return cloneUpdateState();
}

function centeredBounds(size, display = screen.getPrimaryDisplay()) {
  const { workArea } = display;
  return {
    width: Math.min(size.width, workArea.width),
    height: Math.min(size.height, workArea.height),
    x: Math.round(workArea.x + (workArea.width - Math.min(size.width, workArea.width)) / 2),
    y: Math.round(workArea.y + (workArea.height - Math.min(size.height, workArea.height)) / 2),
  };
}

function getToolbarWindowBounds() {
  if (lastToolbarBounds) return constrainToolbarBoundsToWorkArea(lastToolbarBounds);
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) || screen.getPrimaryDisplay();
  const { workArea } = display;
  return {
    width: TOOLBAR_WINDOW_SIZE.width,
    height: TOOLBAR_WINDOW_SIZE.height,
    x: Math.round(workArea.x + (workArea.width - TOOLBAR_WINDOW_SIZE.width) / 2),
    y: Math.round(workArea.y + 12),
  };
}

function constrainToolbarBoundsToWorkArea(bounds) {
  const center = {
    x: Math.round(bounds.x + bounds.width / 2),
    y: Math.round(bounds.y + bounds.height / 2),
  };
  const display = screen.getDisplayNearestPoint(center) || screen.getPrimaryDisplay();
  const { workArea } = display;
  const width = Math.min(Math.max(bounds.width, TOOLBAR_MIN_SIZE.width), workArea.width);
  const height = Math.min(Math.max(bounds.height, TOOLBAR_MIN_SIZE.height), workArea.height);
  return {
    width,
    height,
    x: Math.round(Math.min(Math.max(bounds.x, workArea.x), workArea.x + workArea.width - width)),
    y: Math.round(Math.min(Math.max(bounds.y, workArea.y), workArea.y + workArea.height - height)),
  };
}

function constrainBoundsToWorkArea(bounds, minimum = EDITOR_MIN_SIZE) {
  const center = {
    x: Math.round(bounds.x + bounds.width / 2),
    y: Math.round(bounds.y + bounds.height / 2),
  };
  const display = screen.getDisplayNearestPoint(center) || screen.getPrimaryDisplay();
  const { workArea } = display;
  const width = Math.min(Math.max(bounds.width, Math.min(minimum.width, workArea.width)), workArea.width);
  const height = Math.min(Math.max(bounds.height, Math.min(minimum.height, workArea.height)), workArea.height);
  return {
    width,
    height,
    x: Math.round(Math.min(Math.max(bounds.x, workArea.x), workArea.x + workArea.width - width)),
    y: Math.round(Math.min(Math.max(bounds.y, workArea.y), workArea.y + workArea.height - height)),
  };
}

function getEditorWindowBounds() {
  return constrainBoundsToWorkArea(lastEditorBounds || centeredBounds(EDITOR_DEFAULT_SIZE));
}

function rememberEditorBounds() {
  if (cropModeBoundsLocked) return;
  if (!mainWindow || mainWindow.isDestroyed() || mainWindowMode !== 'editor' || mainWindow.isMinimized()) return;
  const bounds = mainWindow.getBounds();
  if (bounds.width >= TOOLBAR_WINDOW_SIZE.width && bounds.height >= TOOLBAR_WINDOW_SIZE.height) {
    lastEditorBounds = bounds;
  }
}

function rememberToolbarBounds() {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindowMode !== 'toolbar' || mainWindow.isMinimized()) return;
  const bounds = mainWindow.getBounds();
  if (bounds.width >= TOOLBAR_MIN_SIZE.width && bounds.height >= TOOLBAR_MIN_SIZE.height) {
    lastToolbarBounds = bounds;
  }
}

function applyToolbarWindowChrome() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (process.platform === 'darwin') {
    try { mainWindow.setWindowButtonVisibility(false); } catch (_) {}
    try { mainWindow.setVibrancy(null); } catch (_) {}
  }
  try { mainWindow.setBackgroundColor('#00000000'); } catch (_) {}
  try { mainWindow.setHasShadow(false); } catch (_) {}
}

function applyToolbarWindowMode(options = {}) {
  if (mainWindowMode === 'editor') rememberEditorBounds();
  mainWindowMode = 'toolbar';
  applyToolbarWindowChrome();

  if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  mainWindow.setMinimumSize(TOOLBAR_MIN_SIZE.width, TOOLBAR_MIN_SIZE.height);
  mainWindow.setResizable(false);
  mainWindow.setMaximizable(false);
  if (typeof mainWindow.setFullScreenable === 'function') mainWindow.setFullScreenable(false);
  mainWindow.setContentProtection(false);
  mainWindow.setSkipTaskbar(process.platform === 'darwin');
  try { mainWindow.setAlwaysOnTop(true, process.platform === 'darwin' ? 'floating' : 'normal'); } catch (_) { mainWindow.setAlwaysOnTop(true); }
  ensureVisibleOnAllWorkspaces(mainWindow);
  mainWindow.setBounds(getToolbarWindowBounds(), false);

  if (options.show) {
    if (recordingInProgress) {
      mainWindow.hide();
      return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (process.platform === 'darwin') {
      mainWindow.showInactive();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  }
}

function applyEditorWindowMode(options = {}) {
  const wasEditor = mainWindowMode === 'editor';
  mainWindowMode = 'editor';
  if (process.platform === 'darwin') {
    try { mainWindow.setWindowButtonVisibility(true); } catch (_) {}
    try { mainWindow.setVibrancy('under-window'); } catch (_) {}
  }

  mainWindow.setResizable(true);
  mainWindow.setMaximizable(true);
  if (typeof mainWindow.setFullScreenable === 'function') mainWindow.setFullScreenable(true);
  mainWindow.setContentProtection(false);
  mainWindow.setMinimumSize(EDITOR_MIN_SIZE.width, EDITOR_MIN_SIZE.height);
  mainWindow.setSkipTaskbar(false);
  try { mainWindow.setAlwaysOnTop(false); } catch (_) {}
  try { mainWindow.setHasShadow(true); } catch (_) {}

  if (!wasEditor || !mainWindow.isVisible()) {
    mainWindow.setBounds(getEditorWindowBounds(), false);
  }

  if (options.show) {
    if (recordingInProgress) {
      mainWindow.hide();
      return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (process.platform === 'darwin') {
      ensureVisibleOnAllWorkspaces(mainWindow);
      mainWindow.showInactive();
    } else {
      mainWindow.show();
      mainWindow.moveTop();
      mainWindow.focus();
    }
  }
}

function showMainWindowForCurrentMode(options = {}) {
  if (recordingInProgress && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide();
    return;
  }
  if (mainWindowMode === 'editor') applyEditorWindowMode({ show: true, ...options });
  else applyToolbarWindowMode({ show: true, ...options });
}


function isCaptureDataToastPayload(payload) {
  return payload?.type === 'single' || payload?.type === 'multi' || Array.isArray(payload?.screens);
}

function getPreviewToastDataUrl(payload) {
  if (typeof payload?.dataUrl === 'string') return payload.dataUrl;
  return payload?.screens?.find?.((screenData) => typeof screenData?.dataUrl === 'string')?.dataUrl || '';
}

function getPreviewToastDisplay() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    const bounds = mainWindow.getBounds();
    return screen.getDisplayNearestPoint({
      x: Math.round(bounds.x + bounds.width / 2),
      y: Math.round(bounds.y + bounds.height / 2),
    }) || screen.getPrimaryDisplay();
  }
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) || screen.getPrimaryDisplay();
}

function triggerPreviewToast(payload) {
  const dataUrl = getPreviewToastDataUrl(payload);
  if (!dataUrl) return;

  pendingPreviewToastPayload = payload;

  if (previewToastWindow && !previewToastWindow.isDestroyed()) {
    previewToastWindow.close();
  }

  const toastSize = { width: 240, height: 192 };
  const margin = 18;
  const { workArea } = getPreviewToastDisplay();
  const toastWindow = new BrowserWindow({
    width: toastSize.width,
    height: toastSize.height,
    x: Math.round(workArea.x + workArea.width - toastSize.width - margin),
    y: Math.round(workArea.y + workArea.height - toastSize.height - margin),
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    show: false,
    ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      sandbox: false,
    },
  });

  previewToastWindow = toastWindow;

  toastWindow.setAlwaysOnTop(true, process.platform === 'darwin' ? 'floating' : 'normal');

  const captureMode = isCaptureDataToastPayload(payload) ? 'fullscreen' : (payload?.captureMode || 'region');
  try { toastWindow.setHasShadow(false); } catch (_) {}
  toastWindow.loadFile(path.join(__dirname, 'renderer', 'preview-toast.html'), {
    query: {
      captureMode,
    },
  });
  toastWindow.once('ready-to-show', () => {
    if (toastWindow.isDestroyed()) return;
    if (process.platform === 'darwin') toastWindow.showInactive();
    else toastWindow.show();
  });
  let toastCloseTimer = setTimeout(() => {
    if (!toastWindow.isDestroyed()) {
      toastWindow.close();
    }
  }, 5000);

  toastWindow.on('closed', () => {
    clearTimeout(toastCloseTimer);
    if (previewToastWindow === toastWindow) previewToastWindow = null;
  });

  // Allow renderer to keep toast alive while dragging
  toastWindow.on('move', () => {
    // User moved the toast — give them more time to drag it to Desktop/Finder
    if (toastCloseTimer) {
      clearTimeout(toastCloseTimer);
      toastCloseTimer = setTimeout(() => {
        if (!toastWindow.isDestroyed()) toastWindow.close();
      }, 8000);
    }
  });
}



function notifyRendererCaptureModeStarted() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('capture-mode-started');
}

function notifyRendererCaptureFinished() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('capture-finished');
}

function unregisterCaptureEscapeShortcut() {
  if (!captureEscapeShortcutRegistered) return;
  try { globalShortcut.unregister('Esc'); } catch (_) {}
  captureEscapeShortcutRegistered = false;
}

function closeCaptureWindows() {
  captureWindows.forEach(w => { if (!w.isDestroyed()) w.close(); });
  captureWindows = [];
  unregisterCaptureEscapeShortcut();
}

function cancelActiveCapture() {
  closeCaptureWindows();
  if (recordingRegionSelection) {
    recordingRegionSelection.resolve(null);
    recordingRegionSelection = null;
    notifyRendererCaptureFinished();
    if (mainWindow) showMainWindowForCurrentMode(true);
    return;
  }
  const returnMode = pendingCaptureReturnMode;
  pendingCaptureReturnMode = null;
  notifyRendererCaptureFinished();
  if (mainWindow) {
    if (returnMode === 'editor') applyEditorWindowMode({ show: true, noFocus: true });
    else showMainWindowForCurrentMode(true);
  }
}

function registerCaptureEscapeShortcut() {
  unregisterCaptureEscapeShortcut();
  try {
    captureEscapeShortcutRegistered = globalShortcut.register('Esc', cancelActiveCapture);
  } catch (error) {
    captureEscapeShortcutRegistered = false;
    console.error('[orange-fuji][capture] failed to register Escape cancel shortcut:', error.message);
  }
}

function openPreferencesWindow() {
  if (preferencesWindow && !preferencesWindow.isDestroyed()) {
    preferencesWindow.focus();
    return;
  }

  preferencesWindow = new BrowserWindow({
    width: 420,
    height: 700,
    minWidth: 420,
    minHeight: 320,
    maxWidth: 420,
    resizable: false,
    minimizable: false,
    maximizable: false,
    closable: true,
    movable: true,
    center: true,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    vibrancy: process.platform === 'darwin' ? 'under-window' : undefined,
    visualEffectState: 'active',
    transparent: process.platform === 'darwin',
    backgroundColor: process.platform === 'darwin' ? '#00000000' : '#f5f1ec',
    autoHideMenuBar: true,
    title: 'Orange Fuji Settings',
    show: false,
    webPreferences: getAppWebPreferences(),
  });

  // The renderer measures its tallest tab and asks us to resize (see
  // `resize-preferences`). Show once that arrives, with a safety fallback.
  const showFallback = setTimeout(() => {
    if (preferencesWindow && !preferencesWindow.isDestroyed() && !preferencesWindow.isVisible()) {
      preferencesWindow.show();
    }
  }, 800);

  preferencesWindow.loadFile(path.join(__dirname, 'renderer', 'preferences.html'));
  preferencesWindow.on('closed', () => {
    clearTimeout(showFallback);
    preferencesWindow = null;
  });
}

function applyPreferencesSize(height) {
  if (!preferencesWindow || preferencesWindow.isDestroyed()) return { height: 0 };
  const display = screen.getPrimaryDisplay();
  const maxHeight = Math.max(420, display.workAreaSize.height - 40);
  const target = Math.min(Math.max(Math.round(Number(height) || 0), 360), maxHeight);
  if (!target) return { height: 0 };
  preferencesWindow.setContentSize(420, target);
  if (!preferencesWindow.isVisible()) preferencesWindow.show();
  return { height: target };
}

function openLicenseWindow() {
  if (licenseWindow && !licenseWindow.isDestroyed()) {
    licenseWindow.focus();
    return;
  }

  licenseWindow = new BrowserWindow({
    width: 520,
    height: 390,
    resizable: false,
    minimizable: false,
    maximizable: false,
    closable: true,
    movable: true,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 16 },
    vibrancy: process.platform === 'darwin' ? 'under-window' : undefined,
    visualEffectState: 'active',
    transparent: process.platform === 'darwin',
    backgroundColor: process.platform === 'darwin' ? '#00000000' : '#252525',
    autoHideMenuBar: true,
    title: 'Orange Fuji — License',
    webPreferences: getAppWebPreferences(),
  });

  licenseWindow.loadFile(path.join(__dirname, 'renderer', 'license.html'));
  licenseWindow.on('closed', () => {
    licenseWindow = null;
  });
}

let onboardingWindow = null;
let onboardingSkippedThisSession = false;

function openOnboardingWindow(options = {}) {
  const { activate = false, force = false } = options;
  if (onboardingWindow && !onboardingWindow.isDestroyed()) {
    // No robar foco salvo que se pida explícitamente (primer arranque).
    if (activate) {
      try { onboardingWindow.show(); onboardingWindow.focus(); } catch (_) {}
    } else {
      try { onboardingWindow.showInactive(); } catch (_) {}
    }
    return onboardingWindow;
  }
  if (!force && onboardingSkippedThisSession) return null;

  onboardingWindow = new BrowserWindow({
    width: 460,
    height: 740,
    resizable: false,
    minimizable: false,
    maximizable: false,
    closable: true,
    movable: true,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    vibrancy: process.platform === 'darwin' ? 'under-window' : undefined,
    visualEffectState: 'active',
    transparent: process.platform === 'darwin',
    backgroundColor: process.platform === 'darwin' ? '#00000000' : '#1e1e22',
    autoHideMenuBar: true,
    title: 'Orange Fuji — Welcome',
    show: false,
    webPreferences: getAppWebPreferences(),
  });

  onboardingWindow.loadFile(path.join(__dirname, 'renderer', 'onboarding.html'));
  onboardingWindow.once('ready-to-show', () => {
    if (!onboardingWindow || onboardingWindow.isDestroyed()) return;
    if (activate) onboardingWindow.show();
    else onboardingWindow.showInactive();
  });
  onboardingWindow.on('closed', () => {
    onboardingWindow = null;
  });
  return onboardingWindow;
}

function closeOnboardingWindow() {
  onboardingSkippedThisSession = true;
  if (onboardingWindow && !onboardingWindow.isDestroyed()) onboardingWindow.close();
}

async function getScreenRecordingStatusForOnboarding() {
  const status = getMacScreenRecordingStatus();
  const asked = Boolean(readSettings().screenPermissionPromptedAt);
  if (status === 'granted') {
    const canCapture = await canReadMacScreenCapture();
    return { status, canCapture, granted: true, asked };
  }
  // Nunca sondear automáticamente antes de haber mostrado el prompt una vez:
  // el probe en estado fresco dispara la ventana nativa de macOS.
  if (!asked) return { status, canCapture: false, granted: false, asked: false };
  const canCapture = await canReadMacScreenCapture();
  return { status, canCapture, granted: canCapture, asked: true };
}

async function requestScreenRecordingPermission() {
  // User-initiated probe: this is the only place that triggers the native
  // macOS TCC prompt. Mark asked BEFORE probing so polling stays safe.
  if (!readSettings().screenPermissionPromptedAt) {
    writeSettings({ screenPermissionPromptedAt: nowIso() });
  }
  const canCapture = await canReadMacScreenCapture();
  const status = getMacScreenRecordingStatus();
  return { status, canCapture, granted: canCapture || status === 'granted' };
}

// El onboarding ya no se muestra al arrancar: el estado TCC tras un reset
// puede reportarse como 'denied' y un probe aquí dispararía el prompt nativo
// duplicando avisos. Flujo único: primer intento de captura → aviso nativo
// (Permitir/No permitir) → si deniega, ensureMacScreenRecordingPermission abre
// el onboarding con "Abrir Ajustes del Sistema".

async function hideMacDesktopIconsForRecording(options = {}) {
  const shouldHide = process.platform === 'darwin' && options?.hideDesktopIcons !== false;
  if (!shouldHide) return;

  if (!desktopIconsHidden) {
    desktopIconsVisibleBeforeRecording = await getMacDesktopIconsVisible();
  }

  await setMacDesktopIconsVisible(false);
  desktopIconsHidden = true;
}

async function restoreMacDesktopIconsAfterRecording() {
  if (process.platform !== 'darwin' || !desktopIconsHidden) return;
  try {
    await setMacDesktopIconsVisible(desktopIconsVisibleBeforeRecording);
  } catch (restoreError) {
    console.error('[orange-fuji][recording] failed to restore desktop icons:', restoreError.message);
  } finally {
    desktopIconsHidden = false;
    desktopIconsVisibleBeforeRecording = true;
  }
}

function debugWindowState(tag) {
  const win = mainWindow;
  console.log('[orange-fuji][window-state]', {
    tag,
    appHidden: typeof app.isHidden === 'function' ? app.isHidden() : null,
    appFocused: typeof app.focus === 'function' ? Boolean(BrowserWindow.getFocusedWindow()) : null,
    hasFocusedWindow: Boolean(BrowserWindow.getFocusedWindow()),
    winExists: Boolean(win),
    winDestroyed: win ? win.isDestroyed() : null,
    winVisible: win && !win.isDestroyed() ? win.isVisible() : null,
    winMinimized: win && !win.isDestroyed() ? win.isMinimized() : null,
    winFocused: win && !win.isDestroyed() ? win.isFocused() : null,
    winLoading: win && !win.isDestroyed() ? win.webContents.isLoading() : null,
  });
}


function getMacScreenRecordingStatus() {
  if (process.platform !== 'darwin') return 'granted';
  try {
    return systemPreferences.getMediaAccessStatus('screen');
  } catch (err) {
    console.error('[orange-fuji] macOS screen recording permission check failed:', err.message);
    return 'unknown';
  }
}

async function openMacScreenRecordingSettings() {
  if (process.platform !== 'darwin') return;
  const urls = [
    'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
    'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_ScreenCapture',
  ];
  for (const url of urls) {
    try {
      await shell.openExternal(url);
      return;
    } catch (_) {}
  }
}

async function canReadMacScreenCapture() {
  if (process.platform !== 'darwin') return true;
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1, height: 1 },
    });
    return sources.some((source) => source?.thumbnail && !source.thumbnail.isEmpty());
  } catch (err) {
    console.error('[orange-fuji] macOS screen recording probe failed:', err.message);
    return false;
  }
}

function waitForMacScreenRecordingDecision(timeoutMs = 600000) {
  // Espera la decisión REAL del usuario sobre el prompt nativo. Resuelve:
  //  - 'granted': el probe de captura funciona (concedió en Ajustes)
  //  - 'denied': TCC pasó explícitamente a denegado durante la espera, o timeout
  // No nos fiamos del estado inicial: tras un reset macOS puede reportar
  // 'denied' aunque nunca se haya preguntado.
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const initialStatus = getMacScreenRecordingStatus();
    let busy = false;
    const tick = async () => {
      if (busy) { setTimeout(tick, 600); return; }
      busy = true;
      try {
        if (await canReadMacScreenCapture()) {
          resolve('granted');
          return;
        }
        const status = getMacScreenRecordingStatus();
        if (status === 'granted') {
          resolve('granted');
          return;
        }
        // Transición explícita a denegado mientras esperábamos = usuario pulsó
        // "Denegar" en el aviso nativo → resolver sin esperar el timeout.
        if (initialStatus !== 'denied' && status === 'denied') {
          resolve('denied');
          return;
        }
        if (Date.now() - startedAt > timeoutMs) {
          resolve('denied');
          return;
        }
      } finally {
        busy = false;
      }
      setTimeout(tick, 600);
    };
    tick();
  });
}

let permissionGateInFlight = null;

async function ensureMacScreenRecordingPermission() {
  if (process.platform !== 'darwin') return true;
  if (getMacScreenRecordingStatus() === 'granted' && await canReadMacScreenCapture()) return true;
  if (await canReadMacScreenCapture()) return true;

  const settings = readSettings();
  const alreadyAsked = Boolean(settings.screenPermissionPromptedAt);
  const currentStatus = getMacScreenRecordingStatus();

  // Ya se preguntó en una ejecución anterior y sigue denegado: guía directa,
  // sin disparar probes ni esperas (el aviso nativo ya no volverá a salir).
  if (alreadyAsked && currentStatus === 'denied') {
    pendingPermissionRelaunch = true;
    openOnboardingWindow();
    return false;
  }

  // Gate único: si ya hay una espera en curso, reutilizarla para no disparar
  // un segundo prompt ni abrir otra ventana.
  if (permissionGateInFlight) return permissionGateInFlight;

  permissionGateInFlight = (async () => {
    // Marcar que el aviso nativo se ha mostrado al menos una vez (persistente
    // entre ejecuciones) antes de dispararlo.
    if (!readSettings().screenPermissionPromptedAt) {
      writeSettings({ screenPermissionPromptedAt: nowIso() });
    }
    await canReadMacScreenCapture();
    const decision = await waitForMacScreenRecordingDecision();

    if (decision === 'granted') {
      // desktopCapturer necesita un proceso nuevo para aplicar el permiso.
      app.relaunch();
      app.exit(0);
      return false;
    }

    // Denegó/cerró el aviso nativo → onboarding amistoso con "Abrir Ajustes".
    pendingPermissionRelaunch = true;
    openOnboardingWindow({ force: true });
    return false;
  })();

  try {
    return await permissionGateInFlight;
  } finally {
    permissionGateInFlight = null;
  }
}

async function getDefaultRecordingSource() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: 1, height: 1 },
  });
  return sources.find((source) => String(source.display_id) === String(primaryDisplay.id)) || sources[0];
}



function nativeMacWindowCapturePath() {
  return path.join(app.getPath('temp'), `orange-fuji-window-${process.pid}-${Date.now()}.png`);
}

function runNativeMacWindowCapture(filePath) {
  return new Promise((resolve, reject) => {
    execFile('/usr/sbin/screencapture', ['-i', '-w', '-x', '-t', 'png', filePath], (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function readImageFileAsDataUrl(filePath) {
  const buffer = fs.readFileSync(filePath);
  return `data:image/png;base64,${buffer.toString('base64')}`;
}

async function captureNativeMacWindow() {
  if (process.platform !== 'darwin') return null;
  const filePath = nativeMacWindowCapturePath();
  let completed = false;
  try {
    await runNativeMacWindowCapture(filePath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
      return { success: true, canceled: true };
    }
    const dataUrl = readImageFileAsDataUrl(filePath);
    copyDataUrlToClipboard(dataUrl);
    autoSaveCaptureDataUrl(dataUrl, 'window');
    recordCaptureHistory(dataUrl, 'window');
    if (mainWindow) {
      applyToolbarWindowMode({ show: true });
      triggerPreviewToast({
        dataUrl,
        captureMode: 'window',
      });
      completed = true;
    }
    return { success: true };
  } catch (err) {
    if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
      return { success: true, canceled: true };
    }
    console.error('[orange-fuji] native macOS window capture failed:', err.message, err.stderr || '');
    throw err;
  } finally {
    try { fs.unlinkSync(filePath); } catch (e) {}
    notifyRendererCaptureFinished();
    if (!completed && mainWindow && !mainWindow.isVisible()) showMainWindowForCurrentMode();
  }
}

function getHighQualityThumbnailSize(minWidth = 1920, minHeight = 1200) {
  const displays = screen.getAllDisplays();
  if (!displays.length) return { width: minWidth, height: minHeight };
  const maxScale = Math.max(...displays.map((display) => display.scaleFactor || 1));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const display of displays) {
    minX = Math.min(minX, display.bounds.x);
    minY = Math.min(minY, display.bounds.y);
    maxX = Math.max(maxX, display.bounds.x + display.bounds.width);
    maxY = Math.max(maxY, display.bounds.y + display.bounds.height);
  }
  return {
    width: Math.max(minWidth, Math.ceil((maxX - minX) * maxScale)),
    height: Math.max(minHeight, Math.ceil((maxY - minY) * maxScale)),
  };
}


function shouldCaptureOrangeFuji(options = {}) {
  return options?.captureOrangeFuji === true;
}

function isOrangeFujiWindowText(value) {
  const text = String(value || '').toLowerCase();
  return text.includes('orange fuji') || text.includes('orange-fuji') || text.includes('pico');
}

function isOrangeFujiWindowSource(source) {
  const id = String(source?.id || '');
  return id.startsWith('window:') && isOrangeFujiWindowText(source?.name);
}

function toPickerSource(source) {
  const id = String(source?.id || '');
  const type = id.startsWith('screen:') ? 'screen' : 'window';
  const thumbnail = source?.thumbnail && !source.thumbnail.isEmpty()
    ? source.thumbnail.toDataURL()
    : '';
  return { id: source.id, name: source.name, type, thumbnail };
}

async function getDesktopSourcesForPicker(types = ['window']) {
  return desktopCapturer.getSources({
    types,
    thumbnailSize: getHighQualityThumbnailSize(),
    fetchWindowIcons: false,
  });
}

async function getWindowSourcesForPicker(options = {}) {
  const includeOrangeFuji = shouldCaptureOrangeFuji(options);
  const windowSources = (await getDesktopSourcesForPicker(['window']))
    .filter((source) => source && source.name && (includeOrangeFuji || !isOrangeFujiWindowSource(source)));

  let pickerSources = windowSources;
  let fallbackReason = '';

  if (pickerSources.length === 0) {
    // Some Windows/GPU combinations can fail to enumerate individual window
    // sources even though screen capture still works. Keep recording usable by
    // falling back to capturable screens instead of showing an empty picker.
    const screenSources = (await getDesktopSourcesForPicker(['screen']))
      .filter((source) => source && source.name);
    pickerSources = screenSources;
    fallbackReason = screenSources.length > 0
      ? 'No capturable windows were found. Select a screen to record instead.'
      : 'No capturable windows or screens were found.';
  }

  // Store full NativeImage references for later use on selection.
  windowPickerSources = pickerSources;
  return { sources: pickerSources.map(toPickerSource), fallbackReason };
}

async function openWindowPickerFallback(options = {}) {
  if (windowPickerWindow && !windowPickerWindow.isDestroyed()) {
    windowPickerWindow.focus();
    return { success: true, fallback: true };
  }

  windowPickerWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    autoHideMenuBar: true,
    title: 'Select Window',
    resizable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  windowPickerWindow.loadFile(path.join(__dirname, 'renderer', 'window-picker.html'));
  windowPickerWindow.on('closed', () => {
    windowPickerWindow = null;
    if (!recordingSourceSelection && mainWindow) showMainWindowForCurrentMode();
  });

  windowPickerWindow.webContents.once('did-finish-load', async () => {
    const payload = await getWindowSourcesForPicker(options);
    windowPickerWindow?.webContents.send('window-sources', payload);
  });

  return { success: true, fallback: true };
}



let finderRestartInProgress = null;

function restartFinder(visible) {
  const flag = visible ? 'true' : 'false';
  execSync(`defaults write com.apple.finder CreateDesktop -bool ${flag}`, { encoding: 'utf8', timeout: 5000 });
  try {
    execSync('killall Finder', { encoding: 'utf8', timeout: 5000 });
  } catch (_) {
    try {
      execSync('open /System/Library/CoreServices/Finder.app', { encoding: 'utf8', timeout: 5000 });
    } catch (_) {}
  }
}

async function setMacDesktopIconsVisible(visible) {
  if (process.platform !== 'darwin') return;
  if (finderRestartInProgress) await finderRestartInProgress;
  finderRestartInProgress = (async () => {
    restartFinder(visible);
  })();
  try {
    await finderRestartInProgress;
  } finally {
    finderRestartInProgress = null;
  }
}

async function getMacDesktopIconsVisible() {
  if (process.platform !== 'darwin') return true;
  try {
    const value = execSync('defaults read com.apple.finder CreateDesktop', { encoding: 'utf8', timeout: 5000 }).trim().toLowerCase();
    return value !== '0' && value !== 'false' && value !== 'no';
  } catch (_) {
    return true;
  }
}

async function withHiddenDesktopIcons(options = {}, action) {
  const shouldHide = process.platform === 'darwin' && options?.hideDesktopIcons !== false;
  if (!shouldHide) return action();
  if (desktopIconsHidden) return action();
  const wasVisible = await getMacDesktopIconsVisible();
  if (!wasVisible) return action();
  try {
    await setMacDesktopIconsVisible(false);
  } catch (hideError) {
    console.error('[orange-fuji][capture] failed to hide desktop icons:', hideError.message);
    return action();
  }
  desktopIconsHidden = true;

  // Give macOS time to repaint the desktop after killing Finder
  await new Promise(resolve => setTimeout(resolve, 350));

  try {
    return await action();
  } finally {
    try {
      await setMacDesktopIconsVisible(wasVisible);
    } catch (restoreError) {
      console.error('[orange-fuji][capture] failed to restore desktop icons:', restoreError.message);
    }
    desktopIconsHidden = false;
  }
}

function copyDataUrlToClipboard(dataUrl) {
  if (!dataUrl) return;
  const image = nativeImage.createFromDataURL(dataUrl);
  clipboard.writeImage(image);
}

function recordingClipboardExtension(mimeType) {
  const mime = String(mimeType || '').toLowerCase();
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('mp4')) return 'mp4';
  return 'webm';
}

function clipboardRecordingPath(extension) {
  const dir = path.join(app.getPath('userData'), 'clipboard');
  fs.mkdirSync(dir, { recursive: true });
  for (const ext of ['mp4', 'webm', 'gif']) {
    if (ext === extension) continue;
    try { fs.rmSync(path.join(dir, `orange-fuji-recording.${ext}`), { force: true }); } catch (_) {}
  }
  return path.join(dir, `orange-fuji-recording.${extension}`);
}

function copyFileToClipboard(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { success: false, error: 'Recording file was not found.' };
  }
  try {
    const fileUrl = pathToFileURL(filePath).href;
    if (process.platform === 'darwin') {
      clipboard.writeBuffer('public.file-url', Buffer.from(fileUrl, 'utf8'));
    } else if (process.platform === 'linux') {
      clipboard.writeBuffer('text/uri-list', Buffer.from(`${fileUrl}\n`, 'utf8'));
    } else {
      clipboard.writeText(filePath);
    }
    return { success: true, path: filePath };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

function copyRecordingDataToClipboard(data, mimeType) {
  if (!data) return { success: false, error: 'Recording payload is empty' };
  const extension = recordingClipboardExtension(mimeType);
  const outputPath = clipboardRecordingPath(extension);
  try {
    const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data);
    fs.writeFileSync(outputPath, bytes);
  } catch (error) {
    return { success: false, error: error.message };
  }
  return copyFileToClipboard(outputPath);
}

function copyCaptureDataToClipboard(captureData) {
  if (!captureData) return;
  if (captureData.type === 'single') {
    copyDataUrlToClipboard(captureData.dataUrl);
    return;
  }
  const orderedScreens = [...(captureData.screens || [])].sort((a, b) => {
    if (a.bounds.y !== b.bounds.y) return a.bounds.y - b.bounds.y;
    return a.bounds.x - b.bounds.x;
  });
  copyDataUrlToClipboard(orderedScreens[0]?.dataUrl);
}

// ── Window Bounds Enumeration ───────────────────────────────────────────────

function getVisibleWindowBounds() {
  try {
    if (process.platform === 'win32') {
      return getWindowBoundsWindows();
    } else if (process.platform === 'darwin') {
      return getWindowBoundsMac();
    }
  } catch (err) {
    console.error('Window enumeration failed:', err.message);
  }
  return [];
}

function isOrangeFujiWindowBound(win) {
  return isOrangeFujiWindowText(win?.name) ||
    isOrangeFujiWindowText(win?.owner) ||
    isOrangeFujiWindowText(win?.title);
}

function filterOrangeFujiWindowBounds(windowBounds, includeOrangeFuji) {
  if (includeOrangeFuji) return windowBounds;
  return (windowBounds || []).filter((win) => !isOrangeFujiWindowBound(win));
}

function getWindowBoundsWindows() {
  // Use UIAutomation .NET assembly (pre-compiled, no CSC needed) with fallback to P/Invoke.
  // UIAutomation is much more reliable in packaged Electron apps where inline C# compilation
  // can be blocked by antivirus or restricted execution contexts.
  const psScript = `
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()
try {
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes

  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $cond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::Window
  )
  $windows = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)

  $results = @()
  foreach ($w in $windows) {
    try {
      if (-not $w.Current.IsOffscreen) {
        $rect = $w.Current.BoundingRectangle
        $name = $w.Current.Name
        if ([string]::IsNullOrWhiteSpace($name)) { continue }
        if ($rect.Width -lt 50 -or $rect.Height -lt 30) { continue }
        if ($rect.IsEmpty) { continue }
        $handle = [int64]$w.Current.NativeWindowHandle
        $pid = [int]$w.Current.ProcessId
        $sourceIds = @()
        if ($handle -gt 0 -and $pid -gt 0) { $sourceIds += "window:$($handle):$($pid)" }
        if ($handle -gt 0) { $sourceIds += "window:$($handle):0" }
        $results += @{
          name = $name
          x = [int]$rect.X
          y = [int]$rect.Y
          width = [int]$rect.Width
          height = [int]$rect.Height
          windowId = $handle
          processId = $pid
          sourceIds = $sourceIds
        }
      }
    } catch { continue }
  }

  if ($results.Count -eq 0) {
    Write-Output '[]'
  } else {
    $json = ConvertTo-Json -InputObject @($results) -Compress -Depth 2
    Write-Output $json
  }
} catch {
  Write-Error $_.Exception.Message
  Write-Output '[]'
}
`;

  const tmpFile = path.join(app.getPath('temp'), 'orange-fuji-enum-win.ps1');
  try {
    fs.writeFileSync(tmpFile, psScript, { encoding: 'utf8' });
  } catch (e) {
    console.error('[orange-fuji] Cannot write temp PS script:', e.message);
    return [];
  }

  try {
    const output = execSync(
      `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${tmpFile}"`,
      { encoding: 'utf8', timeout: 15000, windowsHide: true }
    );
    const trimmed = output.trim();
    if (!trimmed || !trimmed.startsWith('[')) {
      console.error('[orange-fuji] PS window enum: unexpected output:', trimmed.slice(0, 300));
      return [];
    }
    const result = JSON.parse(trimmed);
    // Windows 10/11: UIAutomation BoundingRectangle includes invisible DWM frame
    // and has asymmetric vertical chrome (title bar + drop shadow) that changes with theme/DPI.
    // Keep this as a single calibration block so we can tune capture alignment
    // without touching the rest of the capture pipeline.
    // No frame inset - use bounds as-is. The highlight will be slightly larger
    // than the visible window, giving a comfortable margin around it.
    const corrected = result;
    console.log(`[orange-fuji] UIAutomation window enum OK: ${corrected.length} windows found`);
    return corrected;
  } catch (e) {
    console.error('[orange-fuji] PS window enum failed:', e.message);
    if (e.stderr) console.error('[orange-fuji] stderr:', e.stderr.toString().slice(0, 500));
    return [];
  } finally {
    try { fs.unlinkSync(tmpFile); } catch (e) {}
  }
}

function getWindowBoundsMac() {
  // Prefer Quartz CGWindow metadata because it matches desktopCapturer window ids.
  // Run a Python 2/3 compatible script so the legacy Intel build works on older
  // macOS installs that still expose PyObjC through /usr/bin/python, while new
  // Apple Silicon Macs can use python3 when available.
  const script = `
import json
import sys
try:
    from Quartz import CGWindowListCopyWindowInfo, kCGWindowListOptionOnScreenOnly, kCGWindowListExcludeDesktopElements, kCGNullWindowID
    wl = CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID)
    r = []
    for w in wl:
        b = w.get('kCGWindowBounds', {})
        if w.get('kCGWindowLayer', 0) != 0: continue
        owner = w.get('kCGWindowOwnerName', '') or ''
        name = w.get('kCGWindowName', '') or ''
        title = (owner + ' - ' + name) if name else owner
        width, height = int(b.get('Width', 0)), int(b.get('Height', 0))
        window_id = int(w.get('kCGWindowNumber', 0) or 0)
        owner_pid = int(w.get('kCGWindowOwnerPID', 0) or 0)
        if width < 50 or height < 30: continue
        if window_id <= 0: continue
        source_ids = ['window:%s:0' % window_id]
        if owner_pid > 0:
            source_ids.append('window:%s:%s' % (window_id, owner_pid))
        r.append({
            'name': title,
            'owner': owner,
            'title': name,
            'x': int(b.get('X', 0)),
            'y': int(b.get('Y', 0)),
            'width': width,
            'height': height,
            'windowId': window_id,
            'processId': owner_pid,
            'sourceIds': source_ids,
        })
    sys.stdout.write(json.dumps(r))
except Exception as ex:
    sys.stdout.write('[]')
    sys.stderr.write(str(ex))
`;
  const interpreters = ['python3', '/usr/bin/python3', '/usr/bin/python'];
  for (const interpreter of interpreters) {
    try {
      const output = execSync(`${interpreter} -c ${JSON.stringify(script)}`, {
        encoding: 'utf8', timeout: 5000
      });
      const parsed = JSON.parse(output.trim() || '[]');
      if (parsed.length > 0) return parsed;
    } catch (e) {
      console.error(`Mac window enum error via ${interpreter}:`, e.message);
    }
  }
  return [];
}

function normalizeWindowName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function getDesktopCapturerWindowKey(source) {
  const match = String(source?.id || '').match(/^window:(\d+):/);
  return match ? match[1] : null;
}

function sourceNameMatchesWindow(sourceName, win) {
  const source = normalizeWindowName(sourceName);
  const full = normalizeWindowName(win.name);
  const owner = normalizeWindowName(win.owner);
  const title = normalizeWindowName(win.title);
  if (!source) return false;
  return source === full ||
    (title && source === title) ||
    (owner && source === owner) ||
    (title && source.includes(title)) ||
    (full && full.includes(source));
}

function attachCapturerSourcesToWindowBounds(windowBounds, capturerSources, options = {}) {
  const includeOrangeFuji = shouldCaptureOrangeFuji(options);
  const sources = (capturerSources || [])
    .filter((source) => source && source.id && source.name && (includeOrangeFuji || !isOrangeFujiWindowSource(source)));
  if (sources.length === 0) return windowBounds;

  return windowBounds.map((win) => {
    const sourceIds = Array.isArray(win.sourceIds) ? win.sourceIds : [win.sourceIds].filter(Boolean);
    const candidateIds = new Set(sourceIds.map(String));
    let source = sources.find((item) => candidateIds.has(String(item.id)));

    if (!source && win.windowId) {
      const windowId = String(win.windowId);
      source = sources.find((item) => getDesktopCapturerWindowKey(item) === windowId);
    }

    if (!source) {
      source = sources.find((item) => sourceNameMatchesWindow(item.name, win));
    }

    return source
      ? { ...win, sourceId: source.id, sourceName: source.name }
      : win;
  });
}

// ── Window Creation ─────────────────────────────────────────────────────────


function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showWindowInactiveOnMac(win) {
  if (!win || win.isDestroyed()) return;
  if (process.platform === 'darwin') win.showInactive();
  else win.show();
}

function ensureVisibleOnAllWorkspaces(win) {
  if (process.platform !== 'darwin' || !win || win.isDestroyed()) return;
  try {
    if (typeof win.isVisibleOnAllWorkspaces === 'function' && win.isVisibleOnAllWorkspaces()) return;
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  } catch (_) {}
}

function rectsOverlap(a, b, padding = 0) {
  return !(
    a.x + a.width <= b.x - padding ||
    a.x >= b.x + b.width + padding ||
    a.y + a.height <= b.y - padding ||
    a.y >= b.y + b.height + padding
  );
}

function clampToRange(value, min, max) {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

function getRecordingControlsBounds(targetDisplay, controlSize) {
  const { bounds, workArea } = targetDisplay;
  const margin = 16;
  const defaultBounds = {
    x: Math.round(workArea.x + (workArea.width - controlSize.width) / 2),
    y: Math.round(workArea.y + workArea.height - controlSize.height - margin),
    width: controlSize.width,
    height: controlSize.height,
  };

  if (!lastRecordingRegion || String(lastRecordingRegion.displayId) !== String(targetDisplay.id)) {
    return defaultBounds;
  }

  const work = {
    x: workArea.x - bounds.x,
    y: workArea.y - bounds.y,
    width: workArea.width,
    height: workArea.height,
  };
  const region = {
    x: Math.max(work.x, Math.round(lastRecordingRegion.x)),
    y: Math.max(work.y, Math.round(lastRecordingRegion.y)),
    width: Math.max(1, Math.round(lastRecordingRegion.width)),
    height: Math.max(1, Math.round(lastRecordingRegion.height)),
  };
  region.width = Math.min(region.width, work.x + work.width - region.x);
  region.height = Math.min(region.height, work.y + work.height - region.y);

  const centeredX = region.x + (region.width - controlSize.width) / 2;
  const centeredY = region.y + (region.height - controlSize.height) / 2;
  const candidates = [
    {
      x: clampToRange(centeredX, work.x, work.x + work.width - controlSize.width),
      y: region.y + region.height + margin,
      name: 'below',
    },
    {
      x: clampToRange(centeredX, work.x, work.x + work.width - controlSize.width),
      y: region.y - controlSize.height - margin,
      name: 'above',
    },
    {
      x: region.x + region.width + margin,
      y: clampToRange(centeredY, work.y, work.y + work.height - controlSize.height),
      name: 'right',
    },
    {
      x: region.x - controlSize.width - margin,
      y: clampToRange(centeredY, work.y, work.y + work.height - controlSize.height),
      name: 'left',
    },
  ];

  const fits = (candidate) => (
    candidate.x >= work.x &&
    candidate.y >= work.y &&
    candidate.x + controlSize.width <= work.x + work.width &&
    candidate.y + controlSize.height <= work.y + work.height
  );

  const selected = candidates.find((candidate) => {
    const rect = { ...candidate, width: controlSize.width, height: controlSize.height };
    return fits(candidate) && !rectsOverlap(rect, region, margin);
  });

  if (selected) {
    return {
      x: Math.round(bounds.x + selected.x),
      y: Math.round(bounds.y + selected.y),
      width: controlSize.width,
      height: controlSize.height,
    };
  }

  return defaultBounds;
}

function showRecordingIndicator(options = {}) {
  if (recordingIndicatorWindows.length > 0) {
    recordingIndicatorWindows.forEach(showWindowInactiveOnMac);
    return;
  }

  // Determine which display should show the stop controls
  let targetDisplay = screen.getPrimaryDisplay();
  if (lastRecordingRegion?.displayId) {
    const allDisplays = screen.getAllDisplays();
    const matched = allDisplays.find(d => String(d.id) === String(lastRecordingRegion.displayId));
    if (matched) targetDisplay = matched;
  } else if (lastRecordingSourceId) {
    const sourceIdStr = String(lastRecordingSourceId);
    if (sourceIdStr.startsWith('screen:')) {
      const parts = sourceIdStr.split(':');
      const displayId = parts[1];
      const allDisplays = screen.getAllDisplays();
      const matched = allDisplays.find(d => String(d.id) === displayId);
      if (matched) targetDisplay = matched;
    } else {
      const cursorPoint = screen.getCursorScreenPoint();
      targetDisplay = screen.getDisplayNearestPoint(cursorPoint);
    }
  }

  const controlWidth = 276;
  const controlHeight = 54;
  const allDisplays = screen.getAllDisplays();
  const dimOpacity = 'rgba(0, 0, 0, 0.52)';
  const statusText = lastRecordingRegion ? 'Recording region' : 'Recording';
  const shouldShowRegionOverlay = Boolean(lastRecordingRegion);

  for (const display of allDisplays) {
    const { bounds } = display;
    const regionOnDisplay = lastRecordingRegion && String(lastRecordingRegion.displayId) === String(display.id)
      ? {
          left: Math.max(0, Math.round(lastRecordingRegion.x)),
          top: Math.max(0, Math.round(lastRecordingRegion.y)),
          width: Math.max(1, Math.round(lastRecordingRegion.width)),
          height: Math.max(1, Math.round(lastRecordingRegion.height)),
        }
      : null;
    if (regionOnDisplay) {
      regionOnDisplay.right = Math.max(0, bounds.width - regionOnDisplay.left - regionOnDisplay.width);
      regionOnDisplay.bottom = Math.max(0, bounds.height - regionOnDisplay.top - regionOnDisplay.height);
    }
    const dimBlocks = regionOnDisplay ? `
          <div class="recording-dim" style="left:0;top:0;width:100%;height:${regionOnDisplay.top}px"></div>
          <div class="recording-dim" style="left:0;top:${regionOnDisplay.top}px;width:${regionOnDisplay.left}px;height:${regionOnDisplay.height}px"></div>
          <div class="recording-dim" style="right:0;top:${regionOnDisplay.top}px;width:${regionOnDisplay.right}px;height:${regionOnDisplay.height}px"></div>
          <div class="recording-dim" style="left:0;bottom:0;width:100%;height:${regionOnDisplay.bottom}px"></div>`
      : (lastRecordingRegion ? '<div class="recording-dim full"></div>' : '');
    if (shouldShowRegionOverlay) {
      const overlayWindow = new BrowserWindow({
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        resizable: false,
        movable: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        hasShadow: false,
        show: false,
        autoHideMenuBar: true,
        fullscreenable: true,
        enableLargerThanScreen: true,
        ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
        webPreferences: {
          contextIsolation: false,
          nodeIntegration: true,
          sandbox: false,
        },
      });

      overlayWindow.setAlwaysOnTop(true, 'screen-saver');
      overlayWindow.setContentProtection(true);
      overlayWindow.setIgnoreMouseEvents(true, { forward: true });

      overlayWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            * { box-sizing: border-box; }
            body {
              margin: 0;
              width: 100vw;
              height: 100vh;
              overflow: hidden;
              background: transparent;
              user-select: none;
              pointer-events: none;
            }
            .recording-dim {
              position: fixed;
              background: ${dimOpacity};
              pointer-events: none;
            }
            .recording-dim.full { inset: 0; }
          </style>
        </head>
        <body>
          ${dimBlocks}
        </body>
      </html>
    `)}`);

      overlayWindow.webContents.once('did-finish-load', () => {
        if (overlayWindow.isDestroyed()) return;
        overlayWindow.setBounds({
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
        }, false);
        overlayWindow.showInactive();
      });

      overlayWindow.on('closed', () => {
        recordingIndicatorWindows = recordingIndicatorWindows.filter(w => w !== overlayWindow);
      });

      recordingIndicatorWindows.push(overlayWindow);
    }
  }

  const controlsBounds = getRecordingControlsBounds(targetDisplay, { width: controlWidth, height: controlHeight });
  const controlsWindow = new BrowserWindow({
    width: controlWidth,
    height: controlHeight,
    x: controlsBounds.x,
    y: controlsBounds.y,
    ...(process.platform === 'darwin' ? { acceptFirstMouse: true } : {}),
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
    webPreferences: {
      contextIsolation: false,
      nodeIntegration: true,
      sandbox: false,
    },
  });

  controlsWindow.setAlwaysOnTop(true, 'screen-saver');
  controlsWindow.setContentProtection(true);

  controlsWindow.webContents.once('did-finish-load', () => {
    showWindowInactiveOnMac(controlsWindow);
  });

  controlsWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`
  <!DOCTYPE html>
  <html>
    <head>
      <style>
        * { box-sizing: border-box; }
        body {
          margin: 0;
          width: 100vw;
          height: 100vh;
          overflow: hidden;
          background: transparent;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          user-select: none;
        }
        .recording-controls {
          width: 100vw;
          height: 100vh;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 8px 12px 8px 14px;
          border: 1px solid rgba(255, 255, 255, 0.10);
          border-radius: 12px;
          background: rgba(14, 14, 17, 0.92);
          color: #f5f0eb;
          box-shadow: 0 8px 32px rgba(0,0,0,0.6), 0 1px 0 rgba(255,255,255,0.04) inset;
          backdrop-filter: blur(20px);
          pointer-events: auto;
        }
        .status { display: flex; align-items: center; gap: 9px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; font-weight: 700; letter-spacing: 0.04em; color: rgba(255,255,255,0.7); }
        .dot { width: 10px; height: 10px; border-radius: 50%; background: #ef4444; box-shadow: 0 0 0 1px rgba(239, 68, 68, 0.70), 0 0 18px rgba(239, 68, 68, 0.35); animation: dotPulse 1.2s ease-in-out infinite; }
        @keyframes dotPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.15); box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.90), 0 0 24px rgba(239, 68, 68, 0.50); } }
        button {
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 8px;
          padding: 8px 14px;
          background: rgba(30, 31, 36, 0.95);
          color: #fecaca;
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.04em;
          cursor: pointer;
          outline: none;
          transition: background 0.12s, border-color 0.12s;
          display: flex;
          align-items: center;
          gap: 6px;
        }
        button:focus,
        button:focus-visible {
          outline: none;
          box-shadow: none;
        }
        button::before {
          content: '';
          width: 8px;
          height: 8px;
          border-radius: 2px;
          background: #ef4444;
          flex-shrink: 0;
        }
        button:hover {
          background: rgba(239, 68, 68, 0.15);
          border-color: rgba(239, 68, 68, 0.5);
        }
      </style>
    </head>
    <body>
      <div class="recording-controls">
        <div class="status"><span class="dot"></span><span>${escapeHtml(statusText)}</span></div>
        <button id="stop">Stop</button>
      </div>
      <script>
        const { ipcRenderer } = require('electron');
        const stop = document.getElementById('stop');
        if (stop) stop.addEventListener('click', () => ipcRenderer.send('pro-recording-stop-clicked'));
      </script>
    </body>
  </html>
`)}`);

  controlsWindow.on('closed', () => {
    recordingIndicatorWindows = recordingIndicatorWindows.filter(w => w !== controlsWindow);
  });

  recordingIndicatorWindows.push(controlsWindow);

  // Keep Orange Fuji visible when the renderer is showing the selected stream inline.
  // On macOS, hiding the app window while recording causes the system to
  // activate another app/Space. Content protection already keeps it out of the
  // recording, so leave the window in place.
  if (!options.inlinePreview && mainWindow && !mainWindow.isDestroyed()) {
    if (process.platform !== 'darwin') mainWindow.minimize();
  }
}

function hideRecordingIndicator(options = {}) {
  for (const w of recordingIndicatorWindows) {
    if (!w.isDestroyed()) w.close();
  }
  recordingIndicatorWindows = [];
  lastRecordingSourceId = null;
  lastRecordingRegion = null;
  restoreMacDesktopIconsAfterRecording();

  // Restore Orange Fuji main window when recording ends. On macOS the window
  // is kept in place during recording and the renderer opens the preview, so
  // re-showing it here would create a hide/show Space jump.
  if (!options.skipMainWindowRestore && mainWindow && !mainWindow.isDestroyed() && process.platform !== 'darwin') {
    showMainWindowForCurrentMode({ fromCapture: true });
  }
}

function forceRecordingCleanupForWindowClose() {
  recordingInProgress = false;
  recordingDisplayMediaSourceId = null;
  hideRecordingIndicator({ skipMainWindowRestore: true });
  closeCaptureWindows();
  if (windowPickerWindow && !windowPickerWindow.isDestroyed()) windowPickerWindow.close();
  windowPickerSources = [];
  if (recordingRegionSelection) {
    recordingRegionSelection.resolve(null);
    recordingRegionSelection = null;
  }
  if (recordingSourceSelection) {
    recordingSourceSelection.resolve(null);
    recordingSourceSelection = null;
  }
}

function closeMainWindowAfterRecordingCleanup() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  pendingRecordingWindowClose = false;
  allowMainWindowCloseAfterRecordingCleanup = true;
  mainWindow.close();
}

function requestRecordingCleanupBeforeMainWindowClose(event) {
  if (!recordingInProgress || allowMainWindowCloseAfterRecordingCleanup) return false;
  event.preventDefault();
  if (pendingRecordingWindowClose) return true;
  pendingRecordingWindowClose = true;
  try {
    mainWindow.webContents.send('pro-recording-window-close-requested');
  } catch (error) {
    console.error('[orange-fuji][recording] failed to request close cleanup:', error.message);
  }
  setTimeout(() => {
    if (!pendingRecordingWindowClose) return;
    forceRecordingCleanupForWindowClose();
    closeMainWindowAfterRecordingCleanup();
  }, 2000);
  return true;
}

function closeMainWindowAfterRendererCleanup() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  pendingAppWindowClose = false;
  allowMainWindowCloseAfterRendererCleanup = true;
  mainWindow.close();
}

function requestRendererCleanupBeforeMainWindowClose(event) {
  if (allowMainWindowCloseAfterRendererCleanup) return false;
  event.preventDefault();
  if (pendingAppWindowClose) return true;
  pendingAppWindowClose = true;
  try {
    mainWindow.webContents.send('app-window-close-requested');
  } catch (error) {
    console.error('[orange-fuji] failed to request renderer close cleanup:', error.message);
  }
  setTimeout(() => {
    if (!pendingAppWindowClose) return;
    closeMainWindowAfterRendererCleanup();
  }, 1000);
  return true;
}

function showAboutDialog() {
  if (aboutWindow && !aboutWindow.isDestroyed()) {
    aboutWindow.focus();
    return;
  }

  const pkg = require('../package.json');
  const iconPath = path.join(__dirname, 'assets', 'icons', 'icon.png');
  const iconDataUrl = (() => {
    try {
      const img = nativeImage.createFromPath(iconPath);
      if (img.isEmpty()) return '';
      return img.toDataURL();
    } catch (_) {
      return '';
    }
  })();

  aboutWindow = new BrowserWindow({
    width: 380,
    height: 430,
    resizable: false,
    maximizable: false,
    minimizable: false,
    closable: true,
    movable: true,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    vibrancy: process.platform === 'darwin' ? 'under-window' : undefined,
    visualEffectState: 'active',
    transparent: process.platform === 'darwin',
    backgroundColor: process.platform === 'darwin' ? '#00000000' : '#f5f1ec',
    title: 'About Orange Fuji',
    show: false,
    center: true,
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  aboutWindow.loadFile(path.join(__dirname, 'renderer', 'about.html'), {
    query: { version: pkg.version, description: pkg.description },
  });

  aboutWindow.once('ready-to-show', () => {
    aboutWindow.show();
    aboutWindow.focus();
    aboutWindow.webContents.executeJavaScript(`
      document.getElementById('icon').src = '${iconDataUrl}';
    `);
  });

  aboutWindow.on('closed', () => {
    aboutWindow = null;
  });

  aboutWindow.setMenuBarVisibility(false);
}

function createMainWindow(focusOnReady = false) {
  if (mainWindow && !mainWindow.isDestroyed()) return;
  const pkg = require(path.join(__dirname, '..', 'package.json'));
  mainWindowMode = 'toolbar';
  const toolbarBounds = getToolbarWindowBounds();
  mainWindow = new BrowserWindow({
    ...toolbarBounds,
    type: 'panel',
    minWidth: TOOLBAR_MIN_SIZE.width,
    minHeight: TOOLBAR_MIN_SIZE.height,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    transparent: true,
    frame: false,
    backgroundColor: '#00000000',
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hidden' : 'default',
    alwaysOnTop: true,
    skipTaskbar: process.platform === 'darwin',
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Region recording composites the desktop stream through a canvas in this
      // renderer while the main window is minimized. Keep timers and animation
      // frames running so MediaRecorder receives actual video frames.
      backgroundThrottling: false,
    },
    icon: path.join(__dirname, 'assets', 'icons', 'linux', 'icons', '512x512.png'),
    show: false,
  });


  // Keep the pill visible to external proof recordings. The recording pipeline
  // hides Orange Fuji windows before capturing desktop frames, so capture recursion is
  // handled there instead of by shielding the normal UI from screen capture.
  mainWindow.setContentProtection(false);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  applyToolbarWindowChrome();
  mainWindow.once('ready-to-show', () => {
    showMainWindowForCurrentMode();
    if (focusOnReady) {
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.send('toolbar-open-requested');
    }
  });
  mainWindow.webContents.on('did-finish-load', () => console.log('[orange-fuji][main] did-finish-load'));
  mainWindow.webContents.on('render-process-gone', (_, details) => console.error('[orange-fuji][main] render-process-gone', details));
  mainWindow.webContents.on('did-fail-load', (_, code, desc) => console.error('[orange-fuji][main] did-fail-load', code, desc));
  mainWindow.on('minimize', (event) => {
    if (process.platform === 'darwin') {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('resize', rememberEditorBounds);
  mainWindow.on('move', rememberEditorBounds);
  mainWindow.on('resize', rememberToolbarBounds);
  mainWindow.on('move', rememberToolbarBounds);
  mainWindow.on('close', (event) => {
    if (requestRecordingCleanupBeforeMainWindowClose(event)) return;
    requestRendererCleanupBeforeMainWindowClose(event);
  });
  mainWindow.on('closed', () => {
    allowMainWindowCloseAfterRecordingCleanup = false;
    allowMainWindowCloseAfterRendererCleanup = false;
    pendingRecordingWindowClose = false;
    pendingAppWindowClose = false;
    mainWindowMode = 'toolbar';
    mainWindow = null;
    if (quitRequested) { quitRequested = false; app.quit(); }
  });
}

// ── Screen Capture ──────────────────────────────────────────────────────────

function getNativeImagePixelSize(image) {
  if (!image || image.isEmpty()) return { width: 0, height: 0 };
  const bitmapSize = typeof image.getBitmapSize === 'function' ? image.getBitmapSize() : null;
  const size = bitmapSize && bitmapSize.width > 0 && bitmapSize.height > 0
    ? bitmapSize
    : image.getSize();
  return { width: Math.round(size.width), height: Math.round(size.height) };
}

function getSourceForDisplay(sourceByDisplayId, sources, display, index) {
  return sourceByDisplayId.get(String(display.id)) || sources[index] || sources[0];
}

async function captureAllScreens() {
  const displays = screen.getAllDisplays();
  
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  displays.forEach(d => {
    minX = Math.min(minX, d.bounds.x);
    minY = Math.min(minY, d.bounds.y);
    maxX = Math.max(maxX, d.bounds.x + d.bounds.width);
    maxY = Math.max(maxY, d.bounds.y + d.bounds.height);
  });
  
  const totalWidth = maxX - minX;
  const totalHeight = maxY - minY;
  const maxScale = Math.max(...displays.map(d => d.scaleFactor || 1));
  const maxDisplayWidth = Math.max(...displays.map(d => d.bounds.width * (d.scaleFactor || 1)));
  const maxDisplayHeight = Math.max(...displays.map(d => d.bounds.height * (d.scaleFactor || 1)));

  // Request a thumbnail large enough for the largest physical display and then
  // keep Electron's returned bitmap size. Resizing to logical bounds breaks
  // Retina/HiDPI captures on modern Macs, while this remains compatible with
  // the legacy x64 macOS build where getBitmapSize may not exist.
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: Math.ceil(maxDisplayWidth),
      height: Math.ceil(maxDisplayHeight),
    },
  });

  if (sources.length === 0 || sources.every((source) => !source.thumbnail || source.thumbnail.isEmpty())) {
    // El gate de permisos ya gestionó el aviso nativo/onboarding; aquí solo abortamos.
    throw new Error('No capturable screen sources were returned.');
  }

  const sourceByDisplayId = new Map();
  for (const source of sources) {
    if (source.display_id) sourceByDisplayId.set(String(source.display_id), source);
  }

  const screensData = displays.map((display, index) => {
    const source = getSourceForDisplay(sourceByDisplayId, sources, display, index);
    if (!source || !source.thumbnail || source.thumbnail.isEmpty()) {
      throw new Error(`No source for display ${display.id}`);
    }
    const pixelSize = getNativeImagePixelSize(source.thumbnail);
    const scaleFactor = pixelSize.width > 0 && display.bounds.width > 0
      ? pixelSize.width / display.bounds.width
      : (display.scaleFactor || 1);
    return {
      dataUrl: source.thumbnail.toDataURL(),
      sourceId: source.id,
      bounds: display.bounds,
      scaleFactor,
      pixelSize,
      displayId: display.id,
    };
  });

  if (displays.length > 1) {
    return {
      type: 'multi',
      screens: screensData,
      virtualBounds: { x: minX, y: minY, width: totalWidth, height: totalHeight },
      maxScale,
    };
  }

  const screenData = screensData[0];
  return {
    type: 'single',
    dataUrl: screenData.dataUrl,
    sourceId: screenData.sourceId,
    bounds: screenData.bounds,
    scaleFactor: screenData.scaleFactor,
    pixelSize: screenData.pixelSize,
    displayId: screenData.displayId,
  };
}

async function createCaptureOverlays(captureData, mode = 'region', windowBounds = [], options = {}) {
    const displays = screen.getAllDisplays();
    const readyPromises = [];
    const isRecordingRegionOverlay = process.platform === 'darwin' && mode === 'record-region';
  
    displays.forEach((display) => {
      const win = new BrowserWindow({
        x: display.bounds.x,
        y: display.bounds.y,
        width: display.bounds.width,
        height: display.bounds.height,
        type: 'panel',
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        hasShadow: false,
        skipTaskbar: true,
        resizable: false,
        movable: false,
        fullscreenable: true,
        enableLargerThanScreen: true,
        ...(process.platform === 'darwin' ? { acceptFirstMouse: true } : {}),
        show: false,
        webPreferences: {
          preload: path.join(__dirname, 'preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });
  
      win.setAlwaysOnTop(true, 'screen-saver');
      win.loadFile(path.join(__dirname, 'renderer', 'capture-overlay.html'));
      win.webContents.on('before-input-event', (event, input) => {
        if (input.key === 'Escape') {
          event.preventDefault();
          cancelActiveCapture();
        }
      });
  
      const p = new Promise((resolve) => {
        win.webContents.once('did-finish-load', () => {
          win.setBounds({
            x: display.bounds.x, y: display.bounds.y,
            width: display.bounds.width, height: display.bounds.height,
          });
          if (process.platform === 'darwin') win.showInactive();
          else win.show();
  
          const screenData = captureData.type === 'multi'
            ? captureData.screens.find(s =>
                s.bounds.x === display.bounds.x && s.bounds.y === display.bounds.y &&
                s.bounds.width === display.bounds.width && s.bounds.height === display.bounds.height
              )
            : captureData;
  
          const displayWindowBounds = windowBounds
            .map((wb) => {
              const dx1 = display.bounds.x;
              const dy1 = display.bounds.y;
              const dx2 = display.bounds.x + display.bounds.width;
              const dy2 = display.bounds.y + display.bounds.height;
              const ix1 = Math.max(wb.x, dx1);
              const iy1 = Math.max(wb.y, dy1);
              const ix2 = Math.min(wb.x + wb.width, dx2);
              const iy2 = Math.min(wb.y + wb.height, dy2);
              if (ix2 - ix1 <= 0 || iy2 - iy1 <= 0) return null;
              return {
                ...wb,
                x: ix1 - dx1,
                y: iy1 - dy1,
                width: ix2 - ix1,
                height: iy2 - iy1,
              };
            })
            .filter(Boolean);
  
          win.webContents.send('capture-data', {
            mode,
            type: 'single',
            dataUrl: screenData ? screenData.dataUrl : captureData.dataUrl,
            bounds: display.bounds,
            scaleFactor: screenData?.scaleFactor || display.scaleFactor || 1,
            pixelSize: screenData?.pixelSize,
            displayId: screenData?.displayId || display.id,
            sourceId: screenData?.sourceId,
            windowBounds: displayWindowBounds,
            platform: process.platform,
          });
  
          resolve();
        });
      });
      readyPromises.push(p);
  
      win.on('closed', () => {
        captureWindows = captureWindows.filter(w => w !== win);
        if (captureWindows.length === 0) unregisterCaptureEscapeShortcut();
      });
      captureWindows.push(win);
    });
  
    await Promise.all(readyPromises);
    registerCaptureEscapeShortcut();

    // Once screenshot overlays are visible, lift the toolbar pill above them without stealing app focus
    // only for toolbar-driven captures. Editor shortcut captures should not morph the editor into the pillbar.
    if (mode !== 'record-region' && options.showToolbar !== false && mainWindow && !mainWindow.isDestroyed()) {
      applyToolbarWindowMode();

      if (process.platform === 'darwin') {
        ensureVisibleOnAllWorkspaces(mainWindow);
        try { mainWindow.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { mainWindow.setAlwaysOnTop(true); }
      }

      if (process.platform !== 'darwin') {
        showWindowInactiveOnMac(mainWindow);
        mainWindow.moveTop();
      }
    }
  }

function getOrangeFujiAppWindows() {
  return [mainWindow, preferencesWindow, windowPickerWindow, previewToastWindow]
    .filter((win) => win && !win.isDestroyed());
}

function setOrangeFujiWindowsContentProtection(enabled) {
  for (const win of getOrangeFujiAppWindows()) {
    try {
      win.setContentProtection(enabled);
    } catch (error) {
      console.error('[orange-fuji] failed to update Orange Fuji window content protection:', error.message);
    }
  }
}

async function hideOrangeFujiWindowsBeforeCapture(options = {}) {
  if (shouldCaptureOrangeFuji(options)) {
    setOrangeFujiWindowsContentProtection(false);
    return false;
  }

  // Para captura de región: no ocultar la pill (evita salto de espacio/foco).
  // El pill queda visible pero con contentProtection para no salir en la captura.
  if (options?.mode === 'region' || !options?.mode) {
    setOrangeFujiWindowsContentProtection(true);
    return false;
  }
  // window/fullscreen: ocultar la pill NUNCA (evita el ciclo hide/show que
  // quita foco y cambia de Space en macOS). En su lugar usamos contentProtection.
  if (process.platform === 'darwin') {
    setOrangeFujiWindowsContentProtection(true);
    return false;
  }

  const windowsToHide = getOrangeFujiAppWindows();

  for (const win of windowsToHide) {
    try {
      win.hide();
    } catch (error) {
      console.error('[orange-fuji][capture] failed to hide Orange Fuji window:', error.message);
    }
  }

  await new Promise((resolve) => setTimeout(resolve, process.platform === 'darwin' ? 260 : 160));
  return windowsToHide.length > 0;
}

async function captureRegion(options = {}) {
  notifyRendererCaptureModeStarted();
  const returnMode = mainWindowMode;
  pendingCaptureReturnMode = returnMode === 'editor' ? 'editor' : null;
  try {
    if (!await requireLicense()) {
      notifyRendererCaptureFinished();
      if (mainWindow) showMainWindowForCurrentMode(true);
      return { success: false, error: 'Trial expired. Activate a license to continue.' };
    }
    if (!await ensureMacScreenRecordingPermission()) {
      notifyRendererCaptureFinished();
      if (mainWindow) showMainWindowForCurrentMode(true);
      return { success: false, error: 'Screen Recording permission is required.' };
    }
    await hideOrangeFujiWindowsBeforeCapture({ ...options, mode: 'region' });
    // Region screenshots must honor the "Hide desktop icons" preference too.
    const captureData = await withHiddenDesktopIcons(options, async () => captureAllScreens());
    console.log('[orange-fuji][capture] capture data ready; creating overlays');
    await createCaptureOverlays(captureData, 'region', [], { showToolbar: options?.showToolbar !== false });
    return { success: true };
  } catch (err) {
    pendingCaptureReturnMode = null;
    notifyRendererCaptureFinished();
    console.error('[orange-fuji][capture] capture failed:', err.message);
    if (mainWindow) showMainWindowForCurrentMode(true);
    return { success: false, error: err.message };
  }
}

// ── Local API bridge (AI / MCP integration) ─────────────────────────────────

const API_ENDPOINT_FILE = 'api-endpoint.json';

function ensureApiToken() {
  const settings = readSettings();
  if (settings.apiToken) return settings.apiToken;
  const token = crypto.randomUUID();
  writeSettings({ apiToken: token });
  return token;
}

function apiEndpointFilePath() {
  return path.join(app.getPath('userData'), API_ENDPOINT_FILE);
}

function writeApiEndpointFile(info) {
  try {
    fs.writeFileSync(apiEndpointFilePath(), JSON.stringify(info, null, 2));
  } catch (error) {
    console.error('[orange-fuji][api] failed to write endpoint file:', error.message);
  }
}

function removeApiEndpointFile() {
  try {
    fs.rmSync(apiEndpointFilePath(), { force: true });
  } catch (_) {}
}

function listDisplaysForApi() {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((display) => ({
    id: display.id,
    label: display.label,
    primary: display.id === primaryId,
    bounds: display.bounds,
    workArea: display.workArea,
    scaleFactor: display.scaleFactor,
    rotation: display.rotation,
  }));
}

function pickSourceForDisplay(sources, display) {
  if (!sources || !sources.length) return null;
  const byDisplayId = new Map();
  for (const source of sources) {
    if (source.display_id) byDisplayId.set(String(source.display_id), source);
  }
  return byDisplayId.get(String(display.id)) || sources[0] || null;
}

function normalizeApiRegion(rect, display, scale) {
  const b = display.bounds;
  const x = Number(rect.x);
  const y = Number(rect.y);
  const width = Number(rect.width);
  const height = Number(rect.height);
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null;

  const x0 = Math.max(x, b.x);
  const y0 = Math.max(y, b.y);
  const x1 = Math.min(x + width, b.x + b.width);
  const y1 = Math.min(y + height, b.y + b.height);
  if (x1 <= x0 || y1 <= y0) return null;

  return {
    x: Math.round((x0 - b.x) * scale),
    y: Math.round((y0 - b.y) * scale),
    width: Math.max(1, Math.round((x1 - x0) * scale)),
    height: Math.max(1, Math.round((y1 - y0) * scale)),
  };
}

async function captureForApi({ mode, rect, options = {} } = {}) {
  if (!await requireLicense()) {
    return { success: false, error: 'Trial expired. Activate a license to continue.' };
  }
  if (!await ensureMacScreenRecordingPermission()) {
    return { success: false, error: 'Screen Recording permission is required.' };
  }

  const display = screen.getPrimaryDisplay();
  const scaleFactor = display.scaleFactor || 1;
  const captureDisplaySource = async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: {
        width: Math.ceil(display.bounds.width * scaleFactor),
        height: Math.ceil(display.bounds.height * scaleFactor),
      },
      fetchWindowIcons: false,
    });
    return pickSourceForDisplay(sources, display);
  };

  // API region captures should respect the same desktop-icon preference as the app.
  const source = mode === 'region'
    ? await withHiddenDesktopIcons(
        { hideDesktopIcons: options?.hideDesktopIcons ?? readSettings().hideDesktopIcons },
        captureDisplaySource,
      )
    : await captureDisplaySource();
  if (!source || !source.thumbnail || source.thumbnail.isEmpty()) {
    return { success: false, error: 'No capturable screen source was returned.' };
  }

  let image = source.thumbnail;
  const sourceSize = getNativeImagePixelSize(image);
  const realScale = display.bounds.width > 0 ? sourceSize.width / display.bounds.width : scaleFactor;

  let region = null;
  if (mode === 'region') {
    region = normalizeApiRegion(rect || {}, display, realScale);
    if (!region) return { success: false, error: 'The requested region is empty or outside the primary display.' };
    image = image.crop(region);
  }

  const size = getNativeImagePixelSize(image);
  const dataUrl = image.toDataURL();
  const result = {
    success: true,
    mode: mode === 'region' ? 'region' : 'fullscreen',
    dataUrl,
    width: size.width,
    height: size.height,
    display: { id: display.id, bounds: display.bounds, scaleFactor: realScale },
    region,
  };

  if (options.save) {
    try {
      const filename = typeof options.filename === 'string' && options.filename
        ? String(options.filename).replace(/[\\/]/g, '_').replace(/\.\./g, '_')
        : `orange-fuji-mcp-${result.mode}-${Date.now()}.png`;
      const outputPath = uniqueSavePath(defaultSaveDirectory('pictures'), filename);
      fs.writeFileSync(outputPath, dataUrlToImageBuffer(dataUrl));
      result.savedPath = outputPath;
    } catch (error) {
      result.saveError = error.message;
    }
  }

  if (options.copy) {
    try {
      clipboard.writeImage(nativeImage.createFromDataURL(dataUrl));
      result.copied = true;
    } catch (error) {
      result.copyError = error.message;
    }
  }

  return result;
}

function saveImageForApi(dataUrl, filename) {
  const safeName = typeof filename === 'string' && filename
    ? String(filename).replace(/[\\/]/g, '_').replace(/\.\./g, '_')
    : `orange-fuji-mcp-${Date.now()}.png`;
  const outputPath = uniqueSavePath(defaultSaveDirectory('pictures'), safeName);
  fs.writeFileSync(outputPath, dataUrlToImageBuffer(dataUrl));
  return { success: true, path: outputPath };
}

function copyImageForApi(dataUrl) {
  clipboard.writeImage(nativeImage.createFromDataURL(dataUrl));
  return { success: true };
}

async function startApiBridge() {
  if (apiBridge) return apiBridgeInfo;
  const settings = readSettings();
  if (!settings.apiEnabled) return null;

  const token = settings.apiToken || ensureApiToken();
  apiBridge = createApiBridge({
    token,
    appName: PRODUCT_NAME,
    version: app.getVersion(),
    handlers: {
      listDisplays: () => listDisplaysForApi(),
      getSettings: () => readSettings(),
      updateSettings: (patch) => writeSettings(patch),
      capture: (params) => captureForApi(params),
      copyToClipboard: (dataUrl) => copyImageForApi(dataUrl),
      saveFile: (dataUrl, filename) => saveImageForApi(dataUrl, filename),
    },
  });

  try {
    const address = await apiBridge.listen({ host: '127.0.0.1', port: 0 });
    apiBridgeInfo = {
      host: address.host,
      port: address.port,
      url: `http://${address.host}:${address.port}`,
      token,
      app: PRODUCT_NAME,
      version: app.getVersion(),
      apiVersion: 1,
    };
    writeApiEndpointFile(apiBridgeInfo);
    console.log('[orange-fuji][api] bridge listening on', apiBridgeInfo.url);
    return apiBridgeInfo;
  } catch (error) {
    console.error('[orange-fuji][api] failed to start bridge:', error.message);
    apiBridge = null;
    apiBridgeInfo = null;
    return null;
  }
}

async function stopApiBridge() {
  const bridge = apiBridge;
  apiBridge = null;
  apiBridgeInfo = null;
  removeApiEndpointFile();
  if (bridge) {
    try {
      await bridge.close();
      console.log('[orange-fuji][api] bridge stopped');
    } catch (error) {
      console.error('[orange-fuji][api] failed to stop bridge:', error.message);
    }
  }
}

async function syncApiBridge() {
  const settings = readSettings();
  if (settings.apiEnabled) await startApiBridge();
  else await stopApiBridge();
}

// ── IPC Handlers ────────────────────────────────────────────────────────────


ipcMain.handle('preview-toast-data', async () => {
  const payload = pendingPreviewToastPayload;
  return {
    dataUrl: getPreviewToastDataUrl(payload),
    captureMode: isCaptureDataToastPayload(payload) ? 'fullscreen' : (payload?.captureMode || 'region'),
  };
});

ipcMain.on('preview-toast-clicked', () => {
  const payload = pendingPreviewToastPayload;
  pendingPreviewToastPayload = null;

  if (previewToastWindow && !previewToastWindow.isDestroyed()) {
    previewToastWindow.close();
  }

  if (!payload || !mainWindow || mainWindow.isDestroyed()) return;

  applyEditorWindowMode({ show: true, fromCapture: true });

  if (isCaptureDataToastPayload(payload)) {
    mainWindow.webContents.send('load-capture-data', payload);
  } else {
    mainWindow.webContents.send('load-capture', payload);
  }
});

// Drag the screenshot out of the toast (e.g. drop on Desktop / Finder / Slack)
ipcMain.on('preview-toast-drag-start', (event) => {
  const dataUrl = getPreviewToastDataUrl(pendingPreviewToastPayload);
  if (!dataUrl) return;

  // Don't open the editor when the user drags instead of clicks
  if (previewToastWindow && !previewToastWindow.isDestroyed()) {
    // keep toast alive during drag, close shortly after drop
    setTimeout(() => {
      if (previewToastWindow && !previewToastWindow.isDestroyed()) previewToastWindow.close();
    }, 800);
  }

  try {
    const buffer = dataUrlToImageBuffer(dataUrl);
    if (!buffer || buffer.length === 0) return;
    const tmpFile = path.join(app.getPath('temp'), `OrangeFuji-${Date.now()}.png`);
    fs.writeFileSync(tmpFile, buffer);

    // Create a thumbnail icon for the native drag (macOS Finder shows it under the cursor)
    let icon = nativeImage.createFromDataURL(dataUrl);
    try {
      const size = icon.getSize();
      const maxW = 240;
      if (size.width > maxW) {
        const ratio = maxW / size.width;
        icon = icon.resize({ width: Math.round(size.width * ratio), height: Math.round(size.height * ratio), quality: 'better' });
      }
    } catch (_) {}

    event.sender.startDrag({
      file: tmpFile,
      icon,
    });
  } catch (error) {
    console.error('[orange-fuji][toast] drag failed:', error.message);
  }
});

ipcMain.on('preview-toast-keep-alive', () => {
  // Renderer signals user is hovering/dragging the toast — main already extends on move
});

ipcMain.handle('start-capture', async (event, options = {}) => {
    console.log('[orange-fuji][capture] start-capture invoked');
    const showToolbarBeforeCapture = options?.showToolbar !== false;
    const includeOrangeFuji = shouldCaptureOrangeFuji(options);
    if (showToolbarBeforeCapture && includeOrangeFuji && mainWindow && !mainWindow.isDestroyed()) {
      ensureVisibleOnAllWorkspaces(mainWindow);
      mainWindow.setAlwaysOnTop(true, process.platform === 'darwin' ? 'screen-saver' : 'normal');
      showWindowInactiveOnMac(mainWindow);
      if (process.platform !== 'darwin') mainWindow.moveTop();
    }
    if (showToolbarBeforeCapture && includeOrangeFuji) await new Promise(r => setTimeout(r, 120));
    return captureRegion(options);
  });

async function captureWindow(options = {}) {
  notifyRendererCaptureModeStarted();
  if (!await requireLicense()) {
    notifyRendererCaptureFinished();
    if (mainWindow) showMainWindowForCurrentMode(true);
    return { success: false, error: 'Trial expired. Activate a license to continue.' };
  }
  const includeOrangeFuji = shouldCaptureOrangeFuji(options);
  if (includeOrangeFuji && mainWindow && !mainWindow.isDestroyed()) {
    setOrangeFujiWindowsContentProtection(false);
    ensureVisibleOnAllWorkspaces(mainWindow);
    mainWindow.setAlwaysOnTop(true, process.platform === 'darwin' ? 'screen-saver' : 'normal');
    showWindowInactiveOnMac(mainWindow);
    if (process.platform !== 'darwin') mainWindow.moveTop();
  }
  if (includeOrangeFuji) {
    await new Promise(r => setTimeout(r, process.platform === 'darwin' ? 180 : 80));
  } else {
    await hideOrangeFujiWindowsBeforeCapture(options);
  }
  try {
    if (process.platform === 'darwin') {
      return await captureNativeMacWindow();
    }

    const captureData = await withHiddenDesktopIcons(options, async () => captureAllScreens());
    // Fetch capturer sources before showing the overlay. Native source ids let the
    // overlay select the exact window on macOS/Windows instead of relying on names.
    const windowSources = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: getHighQualityThumbnailSize(),
      fetchWindowIcons: false,
    });
    windowPickerSources = windowSources.filter(s => s && s.name && (includeOrangeFuji || !isOrangeFujiWindowSource(s)));

    const winBounds = attachCapturerSourcesToWindowBounds(
      filterOrangeFujiWindowBounds(getVisibleWindowBounds(), includeOrangeFuji),
      windowPickerSources,
      options,
    )
      .filter((win) => win.sourceId || process.platform !== 'darwin');

    if (winBounds.length === 0) {
      return openWindowPickerFallback(options);
    }

    await createCaptureOverlays(captureData, 'window', winBounds, options);
    return { success: true };
  } catch (err) {
    notifyRendererCaptureFinished();
    if (mainWindow) showMainWindowForCurrentMode(true);
    return { success: false, error: err.message };
  }
}

ipcMain.handle('start-capture-window', async (event, options = {}) => captureWindow(options));

async function captureFullscreen(options = {}) {
  notifyRendererCaptureModeStarted();
  if (!await requireLicense()) {
    notifyRendererCaptureFinished();
    if (mainWindow) showMainWindowForCurrentMode(true);
    return { success: false, error: 'Trial expired. Activate a license to continue.' };
  }
  await hideOrangeFujiWindowsBeforeCapture({ ...options, mode: 'fullscreen' });
  try {
    if (!await ensureMacScreenRecordingPermission()) {
      notifyRendererCaptureFinished();
      if (mainWindow) showMainWindowForCurrentMode(true);
      return { success: false, error: 'Screen Recording permission is required.' };
    }
    // Fullscreen never kills Finder: killall Finder forces a Space switch when
    // the desktop is bare and the next window (OpenCode) is on another Space,
    // which made the capture come back empty. Same fix as region.
    const captureData = await captureAllScreens();
    copyCaptureDataToClipboard(captureData);
    autoSaveCaptureData(captureData, 'fullscreen');
    recordCaptureHistory(captureData, 'fullscreen');
    if (mainWindow) {
      notifyRendererCaptureFinished();
      applyToolbarWindowMode();
      triggerPreviewToast(captureData);
    }
    return { success: true };
  } catch (err) {
    notifyRendererCaptureFinished();
    if (mainWindow) showMainWindowForCurrentMode(true);
    return { success: false, error: err.message };
  }
}

ipcMain.handle('start-capture-fullscreen', async (event, options = {}) => captureFullscreen(options));

ipcMain.on('window-overlay-select', async (event, windowName) => {
  // Use desktopCapturer to get a pixel-perfect capture of the selected window.
  // This avoids the frame inset guessing entirely.
  closeCaptureWindows();

  try {
    // Find matching source by name (best match)
    let selected = windowPickerSources.find(s => s.name === windowName);
    if (!selected) {
      // Fuzzy match: find source whose name contains the window name or vice versa
      selected = windowPickerSources.find(s =>
        s.name.includes(windowName) || windowName.includes(s.name)
      );
    }
    if (!selected) {
      // Re-fetch fresh sources as fallback
      const fresh = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: getHighQualityThumbnailSize() });
      selected = fresh.find(s => s.name === windowName) ||
                 fresh.find(s => s.name.includes(windowName) || windowName.includes(s.name));
    }

    if (selected && !selected.thumbnail.isEmpty()) {
      const dataUrl = selected.thumbnail.toDataURL();
      windowPickerSources = [];
      copyDataUrlToClipboard(dataUrl);
      autoSaveCaptureDataUrl(dataUrl, 'window');
      recordCaptureHistory(dataUrl, 'window');
      if (mainWindow) {
        notifyRendererCaptureFinished();
        applyToolbarWindowMode({ show: true });
        triggerPreviewToast({ dataUrl, captureMode: 'window' });
      }
      return;
    }
  } catch (err) {
    console.error('[orange-fuji] window-overlay-select error:', err.message);
  }

  // Fallback: if no matching source found, just show main window
  windowPickerSources = [];
  notifyRendererCaptureFinished();
  if (mainWindow) showMainWindowForCurrentMode();
});

ipcMain.on('capture-complete', (event, imageDataUrl) => {
  closeCaptureWindows();
  const returnMode = pendingCaptureReturnMode;
  pendingCaptureReturnMode = null;
  copyDataUrlToClipboard(imageDataUrl);
  autoSaveCaptureDataUrl(imageDataUrl, 'region');
  recordCaptureHistory(imageDataUrl, 'region');
  if (mainWindow) {
    notifyRendererCaptureFinished();
    if (returnMode === 'editor') applyEditorWindowMode({ show: true, fromCapture: true });
    else applyToolbarWindowMode();
    triggerPreviewToast({ dataUrl: imageDataUrl, captureMode: 'region' });
  }
});

ipcMain.on('capture-cancel', cancelActiveCapture);

ipcMain.on('recording-region-complete', (event, region) => {
  closeCaptureWindows();
  if (recordingRegionSelection) {
    recordingRegionSelection.resolve(region);
    recordingRegionSelection = null;
  }
  notifyRendererCaptureFinished();
});


ipcMain.on('window-source-select', async (event, sourceId) => {
  try {
    // Use cached sources first (reliable), fall back to re-fetch. For recording,
    // a valid source id is enough; thumbnails are only required for screenshot
    // capture after the picker selection.
    let selected = windowPickerSources.find((s) => s.id === sourceId);
    if (!selected) {
      const sourceTypes = String(sourceId).startsWith('screen:') ? ['screen'] : ['window'];
      const freshSources = await getDesktopSourcesForPicker(sourceTypes);
      selected = freshSources.find((s) => s.id === sourceId);
    }
    if (!selected) {
      if (windowPickerWindow && !windowPickerWindow.isDestroyed()) windowPickerWindow.close();
      windowPickerSources = [];
      recordingSourceSelection?.resolve(null);
      recordingSourceSelection = null;
      if (mainWindow) showMainWindowForCurrentMode();
      return;
    }
    if (windowPickerWindow && !windowPickerWindow.isDestroyed()) windowPickerWindow.close();
    windowPickerSources = [];

    if (recordingSourceSelection) {
      recordingSourceSelection.resolve({ id: selected.id, name: selected.name });
      recordingSourceSelection = null;
      return;
    }

    if (!selected.thumbnail || selected.thumbnail.isEmpty()) {
      if (mainWindow) showMainWindowForCurrentMode();
      return;
    }

    const dataUrl = selected.thumbnail.toDataURL();
    copyDataUrlToClipboard(dataUrl);
    recordCaptureHistory(dataUrl, 'window');
    if (mainWindow) {
      applyToolbarWindowMode({ show: true });
      triggerPreviewToast({ dataUrl, captureMode: 'window' });
    }
  } catch (err) {
    if (windowPickerWindow && !windowPickerWindow.isDestroyed()) windowPickerWindow.close();
    windowPickerSources = [];
    recordingSourceSelection?.reject(err);
    recordingSourceSelection = null;
    if (mainWindow) showMainWindowForCurrentMode();
  }
});

ipcMain.on('window-source-cancel', () => {
  if (windowPickerWindow && !windowPickerWindow.isDestroyed()) windowPickerWindow.close();
  windowPickerSources = [];
  recordingSourceSelection?.resolve(null);
  recordingSourceSelection = null;
  if (mainWindow) showMainWindowForCurrentMode();
});
ipcMain.handle('get-settings', async () => readSettings());

ipcMain.handle('save-settings', async (event, nextSettings = {}) => writeSettings(nextSettings));

ipcMain.handle('get-api-info', async () => ({
  enabled: readSettings().apiEnabled,
  running: Boolean(apiBridgeInfo),
  url: apiBridgeInfo ? apiBridgeInfo.url : '',
  token: apiBridgeInfo ? apiBridgeInfo.token : '',
  version: app.getVersion(),
}));

ipcMain.handle('rotate-api-token', async () => {
  const token = crypto.randomUUID();
  writeSettings({ apiToken: token });
  if (apiBridgeInfo) await stopApiBridge();
  const settings = readSettings();
  if (settings.apiEnabled) await startApiBridge();
  return { url: apiBridgeInfo ? apiBridgeInfo.url : '', token };
});

ipcMain.handle('resize-preferences', (event, height) => applyPreferencesSize(height));

ipcMain.handle('get-license-state', async () => getLicenseState());

ipcMain.handle('activate-license', async (event, email) => {
  try {
    const state = await activateLicense(email);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('license-status-changed');
    }
    return { ok: true, state };
  } catch (error) {
    return { ok: false, error: readableLicenseError(error.message) };
  }
});

ipcMain.handle('deactivate-license', async () => {
  try {
    const state = await deactivateLicense();
    return { ok: true, state };
  } catch (error) {
    return { ok: false, error: error?.message || 'Deactivation failed.' };
  }
});

ipcMain.handle('revalidate-license', async () => {
  try {
    const settings = ensureLocalLicenseSettings();
    if (settings.licenseStatus !== 'active' || !settings.licenseEmail) {
      return { ok: true, state: await getLicenseState() };
    }
    const result = await callLicenseApi('validate-license', {
      email: settings.licenseEmail,
      activationId: settings.licenseActivationId,
      deviceId: settings.deviceId,
    });
    writeSettings({
      licenseStatus: result.status || 'active',
      licenseActivationId: result.activationId || settings.licenseActivationId,
      licenseLastValidatedAt: result.validatedAt || nowIso(),
      licenseKey: result.licenseId || settings.licenseKey || settings.licenseActivationId || '',
      licensePurchasedAt: result.activatedAt || settings.licensePurchasedAt || '',
      licenseDevicesTotal: result.devicesTotal ?? result.maxActivations ?? settings.licenseDevicesTotal,
      licenseDevicesUsed: result.devicesUsed ?? result.activeDevices ?? (settings.licenseDevicesUsed || 1),
    });
    return { ok: true, state: await getLicenseState() };
  } catch (error) {
    return { ok: false, error: error?.message || 'Re-validation failed.' };
  }
});

ipcMain.handle('open-buy-license', async () => {
  await shell.openExternal(BUY_LICENSE_URL);
  return { success: true };
});

ipcMain.handle('open-license-window', async () => {
  openLicenseWindow();
  return { success: true };
});

ipcMain.handle('open-onboarding-window', async () => {
  openOnboardingWindow();
  return { success: true };
});

ipcMain.handle('get-screen-recording-status', async () => getScreenRecordingStatusForOnboarding());

ipcMain.handle('request-screen-recording-permission', async () => requestScreenRecordingPermission());

ipcMain.handle('mark-permission-asked', async () => {
  if (!readSettings().screenPermissionPromptedAt) {
    writeSettings({ screenPermissionPromptedAt: nowIso() });
  }
  return { success: true };
});

ipcMain.handle('open-screen-recording-settings', async () => {
  if (!readSettings().screenPermissionPromptedAt) {
    writeSettings({ screenPermissionPromptedAt: nowIso() });
  }
  pendingPermissionRelaunch = true;
  await openMacScreenRecordingSettings();
  return { success: true };
});

ipcMain.handle('relaunch-app', async () => {
  console.log('[orange-fuji][onboarding] relaunch requested');
  app.relaunch();
  // Dar un respiro a que LaunchServices registre el relaunch pendiente antes
  // de matar el proceso; evita carreras donde la app muere sin reabrirse.
  setTimeout(() => app.exit(0), 150);
});

ipcMain.on('close-onboarding', () => {
  closeOnboardingWindow();
});

ipcMain.handle('open-native-preferences', async () => {
  openPreferencesWindow();
  return { success: true };
});

ipcMain.handle('get-app-update-state', async () => cloneUpdateState());

ipcMain.handle('check-for-app-updates', async () => checkForAppUpdates());

ipcMain.handle('download-app-update', async () => downloadAppUpdate());

ipcMain.handle('install-app-update', async () => installDownloadedAppUpdate());

ipcMain.on('settings-changed', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('settings-changed');
  }
  void syncApiBridge();
});

ipcMain.handle('choose-default-save-path', async (event, currentPath = '') => {
  const result = await dialog.showOpenDialog(preferencesWindow || mainWindow, {
    title: 'Choose default save path',
    defaultPath: typeof currentPath === 'string' && currentPath ? currentPath : defaultSaveDirectory('documents'),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const settings = writeSettings({ defaultSavePath: result.filePaths[0] });
  return { canceled: false, path: settings.defaultSavePath };
});

ipcMain.handle('open-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] }],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const filePath = result.filePaths[0];
  const buffer = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase().slice(1);
  const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp', gif: 'image/gif' }[ext] || 'image/png';
  return `data:${mime};base64,${buffer.toString('base64')}`;
});

ipcMain.handle('save-file', async (event, dataUrl) => {
  const filename = `orange-fuji-screenshot-${Date.now()}.png`;
  let outputPath = configuredDefaultSavePath(filename);

  if (!outputPath) {
    const result = await dialog.showSaveDialog(mainWindow, {
      defaultPath: defaultSavePath('pictures', filename),
      filters: [{ name: 'PNG Image', extensions: ['png'] }, { name: 'JPEG Image', extensions: ['jpg'] }],
    });
    if (result.canceled || !result.filePath) return { success: false };
    outputPath = result.filePath;
  }

  try {
    fs.writeFileSync(outputPath, dataUrlToImageBuffer(dataUrl));
    return { success: true, path: outputPath };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('copy-to-clipboard', async (event, dataUrl) => {
  try {
    clipboard.writeImage(nativeImage.createFromDataURL(dataUrl));
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('read-clipboard-image', async () => {
  try {
    const image = clipboard.readImage();
    if (image.isEmpty()) return null;
    return image.toDataURL();
  } catch (err) {
    return null;
  }
});

ipcMain.on('close-about', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) win.close();
});

ipcMain.handle('window-close', async () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
  return { success: true };
});

ipcMain.handle('window-minimize', async () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (process.platform === 'darwin') mainWindow.hide();
    else mainWindow.minimize();
  }
  return { success: true };
});

ipcMain.handle('window-set-mode', async (event, mode, options = {}) => {
  if (!mainWindow || mainWindow.isDestroyed()) return { success: false };
  if (mode === 'editor') applyEditorWindowMode({ ...options, show: Boolean(options?.show) });
  else applyToolbarWindowMode({ show: Boolean(options?.show) });
  return { success: true, mode: mainWindowMode };
});

ipcMain.handle('window-set-crop-mode', async (event, enabled) => {
  if (!mainWindow || mainWindow.isDestroyed()) return { success: false };
  if (enabled) {
    applyEditorWindowMode({ show: true });
    if (process.platform === 'darwin') {
      try { mainWindow.setWindowButtonVisibility(false); } catch (_) {}
    }
    if (!cropModePreviousBounds) cropModePreviousBounds = mainWindow.getBounds();
    cropModeBoundsLocked = true;
    const display = screen.getDisplayMatching(mainWindow.getBounds());
    const { x, y, width, height } = display.workArea;
    mainWindow.setBounds({ x, y, width, height }, false);
    mainWindow.showInactive();
  } else if (cropModePreviousBounds) {
    mainWindow.setBounds(cropModePreviousBounds, false);
    cropModePreviousBounds = null;
    cropModeBoundsLocked = false;
    if (process.platform === 'darwin') {
      try { mainWindow.setWindowButtonVisibility(true); } catch (_) {}
    }
  } else {
    cropModeBoundsLocked = false;
  }
  return { success: true };
});

ipcMain.handle('window-toggle-maximize', async () => {
  if (!mainWindow || mainWindow.isDestroyed()) return { success: false };
  if (mainWindowMode !== 'editor') applyEditorWindowMode({ show: true });
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
  return { success: true, maximized: mainWindow.isMaximized() };
});

ipcMain.handle('get-displays', () => screen.getAllDisplays());
ipcMain.handle('get-cursor-screen-point', () => screen.getCursorScreenPoint());


ipcMain.handle('pro-recording-indicator-show', async (event, payload = {}) => {
  recordingInProgress = true;
  if (payload?.region) lastRecordingRegion = payload.region;
  showRecordingIndicator({ inlinePreview: Boolean(payload?.inlinePreview) });
  return { success: true };
});

ipcMain.handle('pro-recording-indicator-hide', async (event, payload = {}) => {
  recordingInProgress = false;
  hideRecordingIndicator({ skipMainWindowRestore: Boolean(payload?.skipMainWindowRestore) });
  return { success: true };
});

async function hideOrangeFujiWindowsBeforeRecording() {
  // No ocultar ventanas en macOS: el hide/show provoca salto de Space y robo
  // de foco. Con contentProtection las ventanas no salen en la grabación y el
  // usuario mantiene su app/espacio actual.
  if (process.platform === 'darwin') {
    setOrangeFujiWindowsContentProtection(true);
    await new Promise((resolve) => setTimeout(resolve, 260));
    return;
  }

  const windowsToHide = [mainWindow, preferencesWindow, windowPickerWindow]
    .filter((win) => win && !win.isDestroyed());

  for (const win of windowsToHide) {
    try {
      win.setContentProtection(true);
      win.hide();
    } catch (error) {
      console.error('[orange-fuji][recording] failed to hide Orange Fuji window:', error.message);
    }
  }

  // Let the OS compositor publish the hidden state before Chromium starts
  // reading desktop frames. Without this guard, the first captured frames can
  // contain Orange Fuji itself and create the recursive preview effect.
  await new Promise((resolve) => setTimeout(resolve, process.platform === 'darwin' ? 260 : 160));
}

ipcMain.handle('pro-recording-prepare', async (event, payload = {}) => {
  if (payload?.region) lastRecordingRegion = payload.region;
  if (payload?.captureOrangeFuji !== true) {
    await hideOrangeFujiWindowsBeforeRecording();
  } else {
    setOrangeFujiWindowsContentProtection(false);
    // Do not show Orange Fuji here: after region selection, activating or
    // re-showing an app window can pull macOS out of a full-screen app Space.
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
      try { mainWindow.setAlwaysOnTop(true, 'floating'); } catch (_) { mainWindow.setAlwaysOnTop(true); }
      if (process.platform !== 'darwin') mainWindow.moveTop();
    }
  }
  return { success: true };
});

async function chooseRecordingRegionSource(options = {}) {
  if (recordingRegionSelection) return recordingRegionSelection.promise;

  const promise = new Promise(async (resolve, reject) => {
    recordingRegionSelection = { resolve, reject, promise: null };
    try {
      notifyRendererCaptureModeStarted();
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (process.platform === 'darwin') {
          if (shouldCaptureOrangeFuji(options)) {
            setOrangeFujiWindowsContentProtection(false);
          } else {
            await hideOrangeFujiWindowsBeforeRecording();
          }
        } else {
          lastToolbarBounds = null;
          applyToolbarWindowMode();
          mainWindow.setBounds({ width: TOOLBAR_WINDOW_SIZE.width, height: TOOLBAR_WINDOW_SIZE.height }, false);
          mainWindow.show();
          mainWindow.moveTop();
        }
      }
      await new Promise(r => setTimeout(r, 200));
      if (!await ensureMacScreenRecordingPermission()) {
        throw new Error('Screen Recording permission is required.');
      }
      const captureData = await withHiddenDesktopIcons({ ...options, hideDesktopIcons: false }, async () => captureAllScreens());
      await createCaptureOverlays(captureData, 'record-region', []);
    } catch (error) {
      recordingRegionSelection = null;
      if (mainWindow) showMainWindowForCurrentMode();
      reject(error);
    }
  });
  recordingRegionSelection.promise = promise;
  return promise;
}

function chooseRecordingWindowSource() {
  if (recordingSourceSelection) return recordingSourceSelection.promise;

  const promise = new Promise(async (resolve, reject) => {
    recordingSourceSelection = { resolve, reject, promise: null };
    try {
      if (mainWindow) mainWindow.hide();
      const opened = await openWindowPickerFallback();
      if (!opened?.success) throw new Error('Unable to open the window picker');
    } catch (error) {
      recordingSourceSelection = null;
      reject(error);
    }
  });
  recordingSourceSelection.promise = promise;
  return promise;
}

ipcMain.handle('pro-recording-source', async (event, options = {}) => {
  if (!await requireLicense()) {
    throw new Error('Trial expired. Activate a license to continue.');
  }
  if (!await ensureMacScreenRecordingPermission()) {
    throw new Error('Screen Recording permission is required.');
  }

  await hideMacDesktopIconsForRecording(options);

  try {
    if (options?.mode === 'region') {
      const region = await chooseRecordingRegionSource(options);
      if (!region) {
        await restoreMacDesktopIconsAfterRecording();
        return null;
      }
      lastRecordingSourceId = region.sourceId;
      recordingDisplayMediaSourceId = region.sourceId;
      lastRecordingRegion = region;
      return {
        id: region.sourceId,
        name: 'Selected region',
        mode: 'region',
        region,
        autoZoom: options.autoZoom !== false,
      };
    }

    const source = await chooseRecordingWindowSource();
    if (!source) {
      await restoreMacDesktopIconsAfterRecording();
      return null;
    }
    lastRecordingSourceId = source.id;
    recordingDisplayMediaSourceId = source.id;
    lastRecordingRegion = null;
    return { id: source.id, name: source.name, mode: 'window' };
  } catch (error) {
    await restoreMacDesktopIconsAfterRecording();
    throw error;
  }
});

ipcMain.handle('pro-recording-display-media-source', async (event, payload = {}) => {
  if (!payload?.sourceId) return { success: false };
  recordingDisplayMediaSourceId = payload.sourceId;
  lastRecordingSourceId = payload.sourceId;
  return { success: true };
});

// Native ScreenCaptureKit recorder (macOS only; full Retina resolution).
ipcMain.handle('pro-native-recording-supported', () => nativeRecorder.isSupported());

ipcMain.handle('pro-native-recording-start', async (_event, options = {}) => {
  // Region selection, license, permissions and desktop-icon hiding have
  // already happened in 'pro-recording-source' before this is reached.
  let startOptions = {};
  if (Number.isFinite(options?.fps)) {
    startOptions.fps = Math.max(1, Math.min(120, Math.round(options.fps)));
  }
  if (options?.cursor === 'hidden' || options?.cursor === 'large') {
    startOptions.cursor = options.cursor;
  }
  if (options?.mode === 'region' && options.region) {
    // Region coords are display-relative logical points; the helper maps
    // them onto SCStreamConfiguration.sourceRect.
    startOptions = {
      ...startOptions,
      region: {
        x: Math.round(options.region.x),
        y: Math.round(options.region.y),
        width: Math.round(options.region.width),
        height: Math.round(options.region.height),
      },
    };
  }
  return nativeRecorder.startRecording(startOptions);
});

ipcMain.handle('pro-native-recording-stop', async () => {
  try {
    const result = await nativeRecorder.stopRecording();
    let data = null;
    if (result?.file && fs.existsSync(result.file)) {
      data = fs.readFileSync(result.file);
      fs.rmSync(result.file, { force: true });
    }
    return { ...result, data };
  } finally {
    await restoreMacDesktopIconsAfterRecording().catch(() => {});
  }
});

ipcMain.handle('pro-save-recording', async (event, payload) => {
  const data = payload?.data;
  if (!data) throw new Error('Recording payload is empty');

  const format = payload?.format === 'gif' || payload?.gif ? 'gif' : 'mp4';
  const extension = format === 'gif' ? 'gif' : 'mp4';
  const trimStart = Number.isFinite(payload?.trimStart) && payload.trimStart > 0 ? payload.trimStart : 0;
  const trimEnd = Number.isFinite(payload?.trimEnd) && payload.trimEnd > trimStart ? payload.trimEnd : 0;
  const muted = payload?.muted === true;
  const crop = normalizeCrop(payload?.crop);
  const filename = `orange-fuji-recording-${Date.now()}.${extension}`;
  let outputPath = configuredDefaultSavePath(filename);

  if (!outputPath) {
    const saveResult = await dialog.showSaveDialog(mainWindow, {
      title: 'Save screen recording',
      defaultPath: defaultSavePath('videos', filename),
      buttonLabel: 'Save Recording',
      filters: format === 'gif'
        ? [{ name: 'GIF Animation', extensions: ['gif'] }]
        : [{ name: 'MP4 Video', extensions: ['mp4'] }],
    });
    if (saveResult.canceled || !saveResult.filePath) return { canceled: true };
    outputPath = saveResult.filePath;
  }

  event.sender.send('pro-save-recording-started');

  const inputMime = String(payload?.mimeType || 'video/webm').toLowerCase();
  const inputIsMp4 = inputMime.includes('mp4');
  const inputExtension = inputIsMp4 ? 'mp4' : 'webm';
  const inputPath = tempRecordingPath(inputExtension);
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data);
  fs.writeFileSync(inputPath, bytes);

  const needsProcessing = trimStart > 0 || trimEnd > trimStart || muted || Boolean(crop);

  const finishSave = (result, filePath) => ({
    ...result,
    copiedToClipboard: copyFileToClipboard(filePath).success,
  });

  try {
    // Fast path: the recorder already produced H.264 MP4 and nothing needs to
    // change, so skip the re-encode entirely (no quality loss, instant save).
    if (format === 'mp4' && inputIsMp4 && !needsProcessing) {
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.copyFileSync(inputPath, outputPath);
      return finishSave({ mp4: outputPath }, outputPath);
    }

    let mp4Path = outputPath;
    if (format === 'gif') mp4Path = tempRecordingPath('mp4');

    let mp4;
    try {
      if (format === 'gif' && inputIsMp4 && !needsProcessing) {
        // Feed GIF creation straight from the recorded MP4 — one less
        // generation of lossy re-encoding.
        mp4 = inputPath;
      } else {
        mp4 = await convertWebmToMp4(inputPath, mp4Path, { trimStart, trimEnd, muted, crop });
      }
    } catch (conversionError) {
      fs.rmSync(mp4Path, { force: true });
      if (format === 'mp4') fs.rmSync(outputPath, { force: true });
      // Save in the recorded format so the recording is not lost, but inform the user clearly
      const rawOutputPath = outputPath.replace(/\.[^.]+$/i, `.${inputExtension}`);
      fs.mkdirSync(path.dirname(rawOutputPath), { recursive: true });
      fs.copyFileSync(inputPath, rawOutputPath);
      return finishSave({
        [inputExtension]: rawOutputPath,
        warning: `Saved as .${inputExtension} (bundled ffmpeg/gifski conversion tools are unavailable for ${format.toUpperCase()} export).`,
      }, rawOutputPath);
    }

    if (format === 'gif') {
      try {
        const gifPath = await convertMp4ToGif(mp4, outputPath);
        return finishSave({ gif: gifPath }, gifPath);
      } finally {
        if (mp4 !== inputPath) fs.rmSync(mp4, { force: true });
      }
    }

    return finishSave({ mp4 }, mp4);
  } finally {
    fs.rmSync(inputPath, { force: true });
  }
});

ipcMain.handle('pro-copy-recording', async (event, payload = {}) => {
  try {
    return copyRecordingDataToClipboard(payload?.data, payload?.mimeType);
  } catch (error) {
    return { success: false, error: error.message };
  }
});


ipcMain.handle('pro-trim-recording', async (event, payload) => {
  const data = payload?.data;
  if (!data) throw new Error('Trim payload is empty');
  const trimStart = Number.isFinite(payload?.trimStart) && payload.trimStart > 0 ? payload.trimStart : 0;
  const trimEnd = Number.isFinite(payload?.trimEnd) && payload.trimEnd > trimStart ? payload.trimEnd : 0;
  const crop = normalizeCrop(payload?.crop);
  if (!trimStart && !trimEnd && !crop) return { data, mimeType: payload.mimeType || 'video/webm', format: payload.format || 'mp4' };
  const inputIsMp4 = String(payload?.mimeType || '').toLowerCase().includes('mp4');
  const inputPath = tempRecordingPath(inputIsMp4 ? 'mp4' : 'webm');
  const mp4Path = tempRecordingPath('mp4');
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data);
  fs.writeFileSync(inputPath, bytes);
  try {
    await convertWebmToMp4(inputPath, mp4Path, { trimStart, trimEnd, muted: false, crop });
    const result = fs.readFileSync(mp4Path);
    return { data: result, mimeType: 'video/mp4', format: 'mp4' };
  } finally {
    fs.rmSync(inputPath, { force: true });
    fs.rmSync(mp4Path, { force: true });
  }
});

ipcMain.on('pro-recording-stop-clicked', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('pro-recording-stop-requested');
});

ipcMain.on('pro-recording-window-close-cleaned-up', () => {
  forceRecordingCleanupForWindowClose();
  closeMainWindowAfterRecordingCleanup();
});

ipcMain.on('app-window-close-cleaned-up', (event, payload = {}) => {
  if (payload?.handled) {
    pendingAppWindowClose = false;
    if (quitRequested) closeMainWindowAfterRendererCleanup();
    return;
  }
  closeMainWindowAfterRendererCleanup();
});

// ── App Lifecycle ───────────────────────────────────────────────────────────


function macTrayMenuIcon(name) {
  const image = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icons', 'macos', 'menu', name));
  image.setTemplateImage(true);
  return image;
}

const TRAY_CAPTURE_SHORTCUTS = {
  captureRegion: { accelerator: 'Command+Shift+S', key: 'S' },
  captureWindow: { accelerator: 'Command+Shift+W', key: 'W' },
  captureFullscreen: { accelerator: 'Command+Shift+F', key: 'F' },
  recordScreen: { accelerator: 'Command+Shift+R', key: 'R' },
};

function shortcutAcceleratorsForKey(key) {
  return process.platform === 'darwin'
    ? [`Command+Shift+${key}`, `Control+Shift+${key}`]
    : [`Control+Shift+${key}`];
}

function sendCaptureActionToRenderer(channel) {
  const wasMissing = !mainWindow || mainWindow.isDestroyed();
  if (wasMissing) createMainWindow();
  const send = () => mainWindow?.webContents?.send(channel);
  if (wasMissing || mainWindow?.webContents?.isLoading()) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.once('ready-to-show', send);
    return;
  }
  send();
}

function openMainWindowFromTray() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow(true);
  } else {
    applyToolbarWindowMode({ show: true });
    mainWindow.show();
    mainWindow.focus();
  }
  mainWindow?.webContents?.send('toolbar-open-requested');
}

function quitFromTray() {
  quitRequested = true;
  if (!mainWindow || mainWindow.isDestroyed()) { app.quit(); return; }
  mainWindow.close();
}

const TRAY_HISTORY_THUMB = Object.freeze({ width: 24, height: 18, radius: 4, scale: 2 });

const TRAY_HISTORY_MODE_LABELS = {
  region: 'Region capture',
  window: 'Window capture',
  fullscreen: 'Fullscreen capture',
  screenshot: 'Screenshot',
  recording: 'Screen recording',
};

function applyRoundedCorners(bitmap, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const cx = Math.min(Math.max(px, r), width - r);
      const cy = Math.min(Math.max(py, r), height - r);
      const distance = Math.hypot(px - cx, py - cy);
      if (distance <= r - 0.5) continue;
      const coverage = Math.max(0, Math.min(1, r + 0.5 - distance));
      if (coverage >= 1) continue;
      const offset = (y * width + x) * 4;
      bitmap[offset] = Math.round(bitmap[offset] * coverage);
      bitmap[offset + 1] = Math.round(bitmap[offset + 1] * coverage);
      bitmap[offset + 2] = Math.round(bitmap[offset + 2] * coverage);
      bitmap[offset + 3] = Math.round(bitmap[offset + 3] * coverage);
    }
  }
}

function roundedTrayThumbnail(image) {
  const { width, height, radius, scale } = TRAY_HISTORY_THUMB;
  const size = image.getSize();
  if (!size.width || !size.height) return image;
  const targetRatio = width / height;
  let cropWidth = size.width;
  let cropHeight = Math.round(cropWidth / targetRatio);
  if (cropHeight > size.height) {
    cropHeight = size.height;
    cropWidth = Math.round(cropHeight * targetRatio);
  }
  const cropped = image.crop({
    x: Math.max(0, Math.round((size.width - cropWidth) / 2)),
    y: Math.max(0, Math.round((size.height - cropHeight) / 2)),
    width: Math.max(1, Math.min(cropWidth, size.width)),
    height: Math.max(1, Math.min(cropHeight, size.height)),
  });
  const bitmapWidth = width * scale;
  const bitmapHeight = height * scale;
  const scaled = cropped.resize({ width: bitmapWidth, height: bitmapHeight, quality: 'best' });
  const bitmap = Buffer.from(scaled.toBitmap({ scaleFactor: 1 }));
  if (bitmap.length < bitmapWidth * bitmapHeight * 4) return scaled;
  applyRoundedCorners(bitmap, bitmapWidth, bitmapHeight, radius * scale);
  return nativeImage.createFromBitmap(bitmap, {
    width: bitmapWidth,
    height: bitmapHeight,
    scaleFactor: scale,
  });
}

function trayCaptureHistoryIcon(entry) {
  try {
    const image = nativeImage.createFromPath(path.join(captureHistoryDirectory(), entry.thumb));
    if (image.isEmpty()) return undefined;
    return roundedTrayThumbnail(image);
  } catch (_) {
    return undefined;
  }
}

function trayCaptureHistoryLabel(entry) {
  const mode = String(entry.mode || 'capture');
  return TRAY_HISTORY_MODE_LABELS[mode] || `${mode.charAt(0).toUpperCase()}${mode.slice(1)} capture`;
}

function trayCaptureHistoryTime(entry) {
  try {
    const date = new Date(entry.createdAt);
    const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (date.toDateString() === new Date().toDateString()) return time;
    const day = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    return `${day}, ${time}`;
  } catch (_) {
    return '';
  }
}

function trayCaptureHistoryMeta(entry) {
  const parts = [];
  const when = trayCaptureHistoryTime(entry);
  if (when) parts.push(when);
  const width = Number(entry.width);
  const height = Number(entry.height);
  if (width > 0 && height > 0) parts.push(`${width} × ${height}`);
  return parts.join(' · ');
}

function menuSupportsSublabel() {
  if (process.platform !== 'darwin') return false;
  const [major, minor] = String(process.getSystemVersion() || '')
    .split('.')
    .map((part) => Number.parseInt(part, 10));
  if (!Number.isFinite(major)) return false;
  return major > 14 || (major === 14 && minor >= 4);
}

function buildNativeTrayMenu(trayIcons) {
  const historyEntries = readCaptureHistory().slice(0, 8);
  const withSublabel = menuSupportsSublabel();
  const historySubmenu = historyEntries.length
    ? [
        ...historyEntries.map((entry) => {
          const label = trayCaptureHistoryLabel(entry);
          const time = trayCaptureHistoryTime(entry);
          const meta = trayCaptureHistoryMeta(entry);
          const item = {
            label: withSublabel || !time ? label : `${label} — ${time}`,
            icon: trayCaptureHistoryIcon(entry),
            toolTip: meta ? `${label} · ${meta}` : label,
            click: () => openCaptureHistoryEntry(entry.id),
          };
          if (withSublabel && meta) item.sublabel = meta;
          return item;
        }),
        { type: 'separator' },
        { label: 'Clear History', click: () => clearCaptureHistory() },
      ]
    : [{ label: 'No captures yet', enabled: false }];

  return Menu.buildFromTemplate([
    { label: 'Open', click: () => openMainWindowFromTray() },
    { type: 'separator' },
    { label: 'Preferences...', click: () => openPreferencesWindow() },
    { type: 'separator' },
    { label: 'Capture Region', accelerator: TRAY_CAPTURE_SHORTCUTS.captureRegion.accelerator, icon: trayIcons.captureRegion, click: () => sendCaptureActionToRenderer('trigger-capture') },
    { label: 'Capture Window', accelerator: TRAY_CAPTURE_SHORTCUTS.captureWindow.accelerator, icon: trayIcons.captureWindow, click: () => sendCaptureActionToRenderer('trigger-capture-window') },
    { label: 'Capture Fullscreen', accelerator: TRAY_CAPTURE_SHORTCUTS.captureFullscreen.accelerator, icon: trayIcons.captureFullscreen, click: () => sendCaptureActionToRenderer('trigger-capture-fullscreen') },
    { label: 'Record Screen', accelerator: TRAY_CAPTURE_SHORTCUTS.recordScreen.accelerator, icon: trayIcons.recordScreen, click: () => sendCaptureActionToRenderer('trigger-record-screen') },
    { type: 'separator' },
    { label: 'Recent Captures', submenu: historySubmenu },
    { type: 'separator' },
    { label: 'About', click: showAboutDialog },
    { type: 'separator' },
    { label: 'Quit', click: () => quitFromTray() },
  ]);
}

function trayMenuData() {
  return { history: captureHistoryForDisplay() };
}

function hideTrayMenuWindow() {
  clearTimeout(trayMenuShowTimer);
  trayMenuShowTimer = null;
  trayMenuPending = false;
  if (trayMenuWindow && !trayMenuWindow.isDestroyed() && trayMenuWindow.isVisible()) {
    trayMenuWindow.hide();
    trayMenuHiddenAt = Date.now();
  }
}

function positionTrayMenuWindow() {
  if (!trayMenuWindow || trayMenuWindow.isDestroyed()) return;
  const [width, height] = trayMenuWindow.getContentSize();
  let trayBounds = { x: 0, y: 0, width: 0, height: 0 };
  try { trayBounds = tray.getBounds() || trayBounds; } catch (_) {}
  const anchor = {
    x: Math.round(trayBounds.x + trayBounds.width / 2),
    y: Math.round(trayBounds.y + trayBounds.height),
  };
  const display = screen.getDisplayNearestPoint(anchor) || screen.getPrimaryDisplay();
  const { workArea } = display;
  const x = Math.round(Math.min(
    Math.max(anchor.x - width / 2, workArea.x + 6),
    workArea.x + workArea.width - width - 6,
  ));
  const preferredY = anchor.y + 6;
  const y = Math.round(Math.min(
    Math.max(preferredY, workArea.y + 6),
    workArea.y + workArea.height - height - 6,
  ));
  trayMenuWindow.setPosition(x, y);
}

function revealTrayMenuWindow() {
  if (!trayMenuWindow || trayMenuWindow.isDestroyed()) return;
  clearTimeout(trayMenuShowTimer);
  trayMenuShowTimer = null;
  trayMenuPending = false;
  positionTrayMenuWindow();
  trayMenuWindow.show();
  trayMenuWindow.focus();
}

function createTrayMenuWindow() {
  if (trayMenuWindow && !trayMenuWindow.isDestroyed()) return trayMenuWindow;
  trayMenuWindow = new BrowserWindow({
    width: 320,
    height: 520,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    roundedCorners: false,
    acceptFirstMouse: true,
    backgroundColor: '#00000000',
    autoHideMenuBar: true,
    webPreferences: getAppWebPreferences(),
  });
  try { trayMenuWindow.setAlwaysOnTop(true, 'pop-up-menu'); } catch (_) { trayMenuWindow.setAlwaysOnTop(true); }
  if (process.platform === 'darwin') {
    try { trayMenuWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); } catch (_) {}
  }
  trayMenuWindow.loadFile(path.join(__dirname, 'renderer', 'tray-menu.html'));
  trayMenuWindow.on('blur', () => hideTrayMenuWindow());
  trayMenuWindow.on('closed', () => {
    clearTimeout(trayMenuShowTimer);
    trayMenuShowTimer = null;
    trayMenuWindow = null;
  });
  return trayMenuWindow;
}

function showTrayMenuWindow() {
  const win = createTrayMenuWindow();
  if (!win || win.isDestroyed()) return;
  const refresh = () => {
    if (win.isDestroyed()) return;
    win.webContents.send('tray-menu-refresh', trayMenuData());
  };
  clearTimeout(trayMenuShowTimer);
  trayMenuPending = true;
  // Safety net: if the renderer fails to report its height, still show the menu.
  trayMenuShowTimer = setTimeout(revealTrayMenuWindow, 420);
  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', refresh);
  } else {
    refresh();
  }
}

function handleTrayMenuAction(action, payload = {}) {
  hideTrayMenuWindow();
  switch (action) {
    case 'open':
      openMainWindowFromTray();
      break;
    case 'preferences':
      openPreferencesWindow();
      break;
    case 'capture-region':
      sendCaptureActionToRenderer('trigger-capture');
      break;
    case 'capture-window':
      sendCaptureActionToRenderer('trigger-capture-window');
      break;
    case 'capture-fullscreen':
      sendCaptureActionToRenderer('trigger-capture-fullscreen');
      break;
    case 'record-screen':
      sendCaptureActionToRenderer('trigger-record-screen');
      break;
    case 'history-open':
      if (payload?.id) openCaptureHistoryEntry(payload.id);
      break;
    case 'history-clear':
      clearCaptureHistory();
      break;
    case 'about':
      showAboutDialog();
      break;
    case 'quit':
      quitFromTray();
      break;
    default:
      break;
  }
}

function registerTrayMenuIpc() {
  if (trayMenuIpcRegistered) return;
  trayMenuIpcRegistered = true;
  ipcMain.handle('tray-menu-data', () => trayMenuData());
  ipcMain.on('tray-menu-ready', (event, height) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win !== trayMenuWindow || win.isDestroyed()) return;
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) || screen.getPrimaryDisplay();
    const maxHeight = Math.max(240, display.workAreaSize.height - 24);
    const targetHeight = Math.min(Math.max(Math.round(Number(height) || 0), 220), maxHeight);
    const [, currentHeight] = win.getContentSize();
    if (currentHeight !== targetHeight) win.setContentSize(320, targetHeight);
    if (trayMenuPending) revealTrayMenuWindow();
  });
  ipcMain.on('tray-menu-action', (event, payload = {}) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win !== trayMenuWindow) return;
    handleTrayMenuAction(payload?.action, payload?.payload);
  });
  ipcMain.on('tray-menu-close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win !== trayMenuWindow) return;
    hideTrayMenuWindow();
  });
}

function setupTray() {
  if (process.platform !== 'darwin' || tray) return;
  const trayIcons = {
    captureRegion: macTrayMenuIcon('CaptureRegionTemplate.png'),
    captureWindow: macTrayMenuIcon('CaptureWindowTemplate.png'),
    captureFullscreen: macTrayMenuIcon('CaptureFullscreenTemplate.png'),
    recordScreen: macTrayMenuIcon('RecordScreenTemplate.png'),
  };
  const iconPath = path.join(__dirname, 'assets', 'icons', 'macos', 'StatusTemplate-volcano-thicker.png');
  const icon2xPath = path.join(__dirname, 'assets', 'icons', 'macos', 'StatusTemplate-volcano-thicker@2x.png');
  const trayIcon = nativeImage.createEmpty();
  trayIcon.addRepresentation({ scaleFactor: 1, dataURL: readImageFileAsDataUrl(iconPath) });
  if (fs.existsSync(icon2xPath)) {
    trayIcon.addRepresentation({ scaleFactor: 2, dataURL: readImageFileAsDataUrl(icon2xPath) });
  }
  trayIcon.setTemplateImage(true);
  tray = new Tray(trayIcon);
  tray.setToolTip('Orange Fuji');
  registerTrayMenuIpc();

  const popUpNativeTrayMenu = () => {
    hideTrayMenuWindow();
    tray.popUpContextMenu(buildNativeTrayMenu(trayIcons));
  };
  tray.on('click', popUpNativeTrayMenu);
  tray.on('right-click', popUpNativeTrayMenu);
}

applyLegacyUserDataPath();

function macPermissionBlocking() {
  if (process.platform !== 'darwin') return false;
  return getMacScreenRecordingStatus() !== 'granted';
}

async function computeMacPermissionBlocking() {
  if (process.platform !== 'darwin') return false;
  const status = getMacScreenRecordingStatus();
  if (status === 'granted') return false;
  if (status === 'denied' || status === 'unknown') {
    const asked = Boolean(readSettings().screenPermissionPromptedAt);
    if (!asked) return true;
    // Tras conceder y reiniciar, TCC puede seguir en 'denied' unos ms.
    // Reintentar el probe real 3 veces con pausa para no rebotar al onboarding.
    for (let i = 0; i < 3; i++) {
      if (await canReadMacScreenCapture()) return false;
      await new Promise(r => setTimeout(r, 400));
    }
    return true;
  }
  return true; // not-determined: sin decidir, bloqueamos
}

app.whenReady().then(async () => {
  configureApplicationMenu();
  ensureLocalLicenseSettings();
  void maybeSendUsagePing();
  setupRecordingDisplayMediaHandler();
  void syncApiBridge();

  // NUEVO FLUJO: sin permiso, el onboarding ES la app. No se crea el pill,
  // ni tray, ni atajos: el usuario no puede hacer nada hasta conceder.
  const forceDemo = process.argv.includes('--onboarding') || process.argv.includes('--demo-onboarding') || process.env.FORCE_ONBOARDING === '1';
  let blocked = macPermissionBlocking();
  if (blocked && !forceDemo) {
    blocked = await computeMacPermissionBlocking();
  }
  console.log('[orange-fuji][onboarding] boot gate:', { blocked, forceDemo });
  if (blocked || forceDemo) {
    openOnboardingWindow({ activate: true, force: true });
    if (forceDemo && !blocked) {
      // Demo en máquina ya concedida: no bloquear el resto.
      createMainWindow();
      setupAutoUpdater();
      setupTray();
    }
    app.on('activate', () => {
      openOnboardingWindow({ activate: true });
    });
    return;
  }

  createMainWindow();
  setupAutoUpdater();
  setupTray();
  const runWhenWindowReady = (callback) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible() && !mainWindow.webContents.isLoading()) {
      callback();
      return;
    }
    mainWindow.once('ready-to-show', callback);
  };
  const focusAndShowMainWindow = () => {
    if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
    if (process.platform === 'darwin') {
      app.show();
      if (app.dock && typeof app.dock.show === 'function') app.dock.show();
      app.focus({ steal: true });
    }
    showMainWindowForCurrentMode();
    mainWindow.moveTop();
  };
  const triggerCaptureFromShortcut = () => {
    const wasMissingWindow = !mainWindow || mainWindow.isDestroyed();
    if (wasMissingWindow) createMainWindow();

    const shortcutCaptureOptions = () => {
      const settings = readSettings();
      return {
        hideDesktopIcons: settings.hideDesktopIcons,
        captureOrangeFuji: settings.captureOrangeFuji,
        showToolbar: false,
      };
    };

    const startCapture = () => {
      if (recordingInProgress) {
        mainWindow?.webContents?.send('pro-recording-stop-requested');
        return;
      }
      captureRegion(shortcutCaptureOptions());
    };

    if (wasMissingWindow) {
      runWhenWindowReady(startCapture);
      return;
    }
    if (mainWindow?.webContents?.isLoading()) {
      mainWindow.webContents.once('did-finish-load', startCapture);
      return;
    }
    startCapture();
  };

  const triggerWindowCaptureFromShortcut = () => {
    const settings = readSettings();
    captureWindow({
      hideDesktopIcons: settings.hideDesktopIcons,
      captureOrangeFuji: settings.captureOrangeFuji,
      showToolbar: false,
    });
  };

  const triggerFullscreenCaptureFromShortcut = () => {
    const settings = readSettings();
    captureFullscreen({
      hideDesktopIcons: settings.hideDesktopIcons,
      captureOrangeFuji: settings.captureOrangeFuji,
      showToolbar: false,
    });
  };

  const sendShortcutTriggerToRenderer = (channel) => {
    const wasMissingWindow = !mainWindow || mainWindow.isDestroyed();
    if (wasMissingWindow) createMainWindow();
    const sendTrigger = () => mainWindow?.webContents?.send(channel);
    if (wasMissingWindow || mainWindow?.webContents?.isLoading()) {
      runWhenWindowReady(sendTrigger);
      return;
    }
    sendTrigger();
  };

  const shortcutActions = [
    { ...TRAY_CAPTURE_SHORTCUTS.captureRegion, run: triggerCaptureFromShortcut },
    { ...TRAY_CAPTURE_SHORTCUTS.captureWindow, run: triggerWindowCaptureFromShortcut },
    { ...TRAY_CAPTURE_SHORTCUTS.captureFullscreen, run: triggerFullscreenCaptureFromShortcut },
    { ...TRAY_CAPTURE_SHORTCUTS.recordScreen, run: () => sendShortcutTriggerToRenderer('trigger-record-screen') },
  ];

  shortcutActions.flatMap((action) => (
    shortcutAcceleratorsForKey(action.key).map((accelerator) => ({ accelerator, action }))
  )).forEach(({ accelerator, action }) => {
    const ok = globalShortcut.register(accelerator, () => {
      console.log(`[orange-fuji][shortcut] fired: ${accelerator}`);
      debugWindowState('before-shortcut');
      action.run();
      debugWindowState('after-focus-show');
    });
    console.log(`[orange-fuji][shortcut] register ${accelerator}: ${ok ? 'ok' : 'failed'}`);
    if (!ok) console.warn(`[orange-fuji] Failed to register global shortcut: ${accelerator}`);
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    else showMainWindowForCurrentMode();
  });
});

let pendingPermissionRelaunch = false;

ipcMain.on('permission-granted-needs-relaunch', () => {
  pendingPermissionRelaunch = true;
});

app.on('before-quit', (event) => {
  // macOS muestra "Quit and Reopen" tras activar el toggle; para builds ad-hoc
  // ese botón solo hace quit sin reopen. Si el onboarding está esperando el
  // permiso, forzamos relaunch siempre para que el nuevo proceso pique el
  // permiso recién concedido (aunque TCC aún reporte 'denied' hasta reiniciar).
  if (pendingPermissionRelaunch && process.platform === 'darwin') {
    pendingPermissionRelaunch = false;
    try { app.relaunch(); } catch (_) {}
  }
});

app.on('window-all-closed', () => {
  // Keep global shortcuts active on macOS even when all windows are closed,
  // so tray/background usage can still trigger capture and recreate the window.
  if (process.platform !== 'darwin') globalShortcut.unregisterAll();
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  void stopApiBridge();
});
