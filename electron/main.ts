import { app, BrowserWindow, shell } from 'electron';
import type { Tray } from 'electron';
import { join } from 'node:path';
import { registerIpcHandlers } from './ipc';
import type { RegisterIpcHandlersResult } from './ipc';
import { createTray } from './tray';

app.setName('Hidrate');
if (process.platform === 'win32') {
  // Necessário para notificações nativas no Windows (AppUserModelID).
  app.setAppUserModelId('com.hidrate.app');
}
// Permite Web Audio sem gesto prévio (beep do alarme, SPECS §7/§13).
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let ipc: RegisterIpcHandlersResult | null = null;
let isQuitting = false;

const gotSingleInstanceLock = app.requestSingleInstanceLock();

function showWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function createWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) {
    showWindow();
    return mainWindow;
  }

  const window = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 900,
    minHeight: 620,
    title: 'Hidrate',
    backgroundColor: '#f1f5f9',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  mainWindow = window;

  window.once('ready-to-show', () => {
    window.show();
    if (process.env.HIDRATE_DEVTOOLS === '1') {
      window.webContents.openDevTools({ mode: 'detach' });
    }
  });

  window.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      window.hide();
    }
  });

  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(join(__dirname, '../dist/index.html'));
  }

  return window;
}

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showWindow();
  });

  app.whenReady().then(() => {
    ipc = registerIpcHandlers({
      getWindow: () => mainWindow,
      showWindow,
    });

    tray = createTray({
      getWindow: () => mainWindow,
      showWindow,
      onAddGlass: () => {
        // A janela já foi mostrada pelo menu do tray; aqui só avisamos o renderer.
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('tray:add-glass');
        }
      },
      onQuit: () => {
        isQuitting = true;
        app.quit();
      },
    });

    createWindow();

    app.on('activate', () => {
      showWindow();
    });
  });

  app.on('window-all-closed', () => {
    // No Windows o app vive no tray: fechar/esconder a janela não encerra
    // o processo. A saída é explícita (menu do tray ou before-quit).
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (ipc) ipc.clearNotificationTimers();
    if (tray) {
      tray.destroy();
      tray = null;
    }
  });
}
