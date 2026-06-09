const fs = require('fs');
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('path');
const {
  applyProfile,
  getCurrentCodexProfile,
  getPathInfo,
  listBackups,
  restoreBackup
} = require('./codex-config');
const {
  deactivateProfile,
  deleteProfile,
  exportVisibleProfiles,
  getProfileWithSecret,
  getStorePathInfo,
  listProfiles,
  readStore,
  saveImportedProfile,
  saveProfile
} = require('./profile-store');
const { decryptSecret } = require('./secret-store');

function createWindow() {
  const win = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 940,
    minHeight: 620,
    title: 'Codex Account Switcher',
    backgroundColor: '#f5f3ef',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

async function detectActiveProfile(current) {
  const store = readStore();

  for (const profile of store.profiles.filter(item => !item.inactiveAt)) {
    try {
      const apiKey = await decryptSecret(profile.encryptedApiKey);
      const sameProvider = profile.providerId === current.providerId;
      const sameBaseUrl = profile.baseUrl === current.baseUrl;
      const sameModel = profile.model === current.model;
      const sameKey = apiKey === current.apiKey;

      if (sameProvider && sameBaseUrl && sameModel && sameKey) {
        return profile.name;
      }
    } catch {
      // Ignore profiles that cannot be decrypted in the current user context.
    }
  }

  return null;
}

ipcMain.handle('state:get', async () => {
  const current = getCurrentCodexProfile();
  const activeProfile = await detectActiveProfile(current);

  return {
    profiles: await listProfiles(),
    backups: listBackups(),
    current: {
      providerId: current.providerId,
      providerName: current.providerName,
      baseUrl: current.baseUrl,
      wireApi: current.wireApi,
      model: current.model,
      reviewModel: current.reviewModel,
      requiresOpenAIAuth: current.requiresOpenAIAuth,
      maskedApiKey: current.maskedApiKey,
      hasConfig: current.hasConfig,
      hasAuth: current.hasAuth,
      activeProfile
    },
    paths: {
      ...getPathInfo(),
      ...getStorePathInfo()
    }
  };
});

ipcMain.handle('profile:save', async (_event, input) => saveProfile(input));

ipcMain.handle('profile:delete', async (_event, name) => {
  deleteProfile(name);
  return true;
});

ipcMain.handle('profile:deactivate', async (_event, name) => {
  deactivateProfile(name);
  return true;
});

ipcMain.handle('profile:export-visible', async event => {
  const profiles = await exportVisibleProfiles();

  if (!profiles.length) {
    throw new Error('当前列表没有可导出的档案。');
  }

  const win = BrowserWindow.fromWebContents(event.sender);
  const result = await dialog.showSaveDialog(win, {
    title: '导出档案',
    defaultPath: `codex-profiles-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [
      { name: 'JSON 文件', extensions: ['json'] }
    ]
  });

  if (result.canceled || !result.filePath) {
    return { canceled: true, count: 0, filePath: null };
  }

  fs.writeFileSync(result.filePath, `${JSON.stringify(profiles, null, 2)}\n`, 'utf8');

  return {
    canceled: false,
    count: profiles.length,
    filePath: result.filePath
  };
});

ipcMain.handle('profile:apply', async (_event, name) => {
  const profile = await getProfileWithSecret(name);
  const backup = applyProfile(profile);

  return {
    backupDir: backup.backupDir,
    copied: backup.copied
  };
});

ipcMain.handle('profile:import-current', async (_event, name) => {
  const current = getCurrentCodexProfile();

  if (!current.apiKey) {
    throw new Error('当前 auth.json 没有 OPENAI_API_KEY。');
  }

  return saveImportedProfile({
    name,
    providerId: current.providerId,
    providerName: current.providerName,
    baseUrl: current.baseUrl,
    wireApi: current.wireApi,
    model: current.model,
    reviewModel: current.reviewModel,
    requiresOpenAIAuth: current.requiresOpenAIAuth,
    apiKey: current.apiKey
  });
});

ipcMain.handle('backup:restore', async (_event, backupDir) => restoreBackup(backupDir));

app.whenReady().then(() => {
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
