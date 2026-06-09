const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('codexSwitcher', {
  getState: () => ipcRenderer.invoke('state:get'),
  saveProfile: input => ipcRenderer.invoke('profile:save', input),
  deleteProfile: name => ipcRenderer.invoke('profile:delete', name),
  deactivateProfile: name => ipcRenderer.invoke('profile:deactivate', name),
  exportVisibleProfiles: () => ipcRenderer.invoke('profile:export-visible'),
  applyProfile: name => ipcRenderer.invoke('profile:apply', name),
  importCurrentProfile: name => ipcRenderer.invoke('profile:import-current', name),
  restoreBackup: backupDir => ipcRenderer.invoke('backup:restore', backupDir)
});
