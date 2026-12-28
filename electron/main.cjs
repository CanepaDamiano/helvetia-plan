const { app, BrowserWindow, shell, Menu, ipcMain, Notification } = require('electron');
const fs = require('fs');
const path = require('path');

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const ICON_PATH = path.join(__dirname, '../build/icon.png');
const DEFAULT_WINDOW_STATE = {
  width: 1280,
  height: 820,
  isMaximized: false,
};

function getWindowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  try {
    const filePath = getWindowStatePath();
    if (!fs.existsSync(filePath)) return { ...DEFAULT_WINDOW_STATE };
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_WINDOW_STATE };

    const state = {
      width:
        typeof parsed.width === 'number' && Number.isFinite(parsed.width)
          ? Math.max(900, Math.round(parsed.width))
          : DEFAULT_WINDOW_STATE.width,
      height:
        typeof parsed.height === 'number' && Number.isFinite(parsed.height)
          ? Math.max(620, Math.round(parsed.height))
          : DEFAULT_WINDOW_STATE.height,
      isMaximized: Boolean(parsed.isMaximized),
    };

    if (
      typeof parsed.x === 'number' &&
      Number.isFinite(parsed.x) &&
      typeof parsed.y === 'number' &&
      Number.isFinite(parsed.y)
    ) {
      state.x = Math.round(parsed.x);
      state.y = Math.round(parsed.y);
    }

    return state;
  } catch {
    return { ...DEFAULT_WINDOW_STATE };
  }
}

function saveWindowState(state) {
  try {
    const filePath = getWindowStatePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // Ignore window state write errors
  }
}

/** @type {BrowserWindow | null} */
let mainWindow = null;

function createApplicationMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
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
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [isMac ? { role: 'close' } : { role: 'quit' }],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        ...(isDev ? [{ role: 'toggleDevTools' }] : []),
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac ? [{ type: 'separator' }, { role: 'front' }] : [{ role: 'close' }]),
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function isExternalUrl(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function createWindow() {
  const windowState = loadWindowState();
  let saveTimer = null;

  const updateBoundsIfNormal = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMaximized() || mainWindow.isMinimized() || mainWindow.isFullScreen()) {
      return;
    }
    const bounds = mainWindow.getNormalBounds();
    windowState.width = Math.max(900, bounds.width);
    windowState.height = Math.max(620, bounds.height);
    windowState.x = bounds.x;
    windowState.y = bounds.y;
  };

  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      updateBoundsIfNormal();
      saveWindowState(windowState);
    }, 300);
  };

  const windowOptions = {
    width: windowState.width,
    height: windowState.height,
    minWidth: 900,
    minHeight: 620,
    show: false,
    title: 'HelvetiaPlan',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    backgroundColor: '#0B0B0D',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  };

  if (typeof windowState.x === 'number' && typeof windowState.y === 'number') {
    windowOptions.x = windowState.x;
    windowOptions.y = windowState.y;
  }

  mainWindow = new BrowserWindow(windowOptions);

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (windowState.isMaximized) {
      mainWindow.maximize();
    }
    mainWindow.show();
  });

  mainWindow.on('maximize', () => {
    windowState.isMaximized = true;
    saveWindowState(windowState);
  });

  mainWindow.on('unmaximize', () => {
    windowState.isMaximized = false;
    updateBoundsIfNormal();
    saveWindowState(windowState);
  });

  mainWindow.on('resize', scheduleSave);
  mainWindow.on('move', scheduleSave);

  mainWindow.on('close', () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      windowState.isMaximized = mainWindow.isMaximized();
      updateBoundsIfNormal();
    }
    saveWindowState(windowState);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devServerUrl = process.env.VITE_DEV_SERVER_URL;
    const isAllowedDev = devServerUrl && url.startsWith(devServerUrl);
    const isLocalFile = url.startsWith('file://');

    if (!isAllowedDev && !isLocalFile && isExternalUrl(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    app.setName('HelvetiaPlan');
    ipcMain.handle('helvetia:notify', (_event, payload) => {
      try {
        if (!Notification.isSupported()) return false;
        const title = typeof payload?.title === 'string' ? payload.title : 'HelvetiaPlan';
        const body = typeof payload?.body === 'string' ? payload.body : '';
        const notif = new Notification({
          title,
          body,
          icon: ICON_PATH,
        });
        notif.on('click', () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
          }
        });
        notif.show();
        return true;
      } catch {
        return false;
      }
    });
    createApplicationMenu();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
