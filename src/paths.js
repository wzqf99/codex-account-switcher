const os = require('os');
const path = require('path');

const homeDir = os.homedir();
const codexHome = process.env.CODEX_HOME || path.join(homeDir, '.codex');
const switcherHome = process.env.CODEX_SWITCHER_HOME || path.join(homeDir, '.codex-account-switcher');

module.exports = {
  homeDir,
  codexHome,
  switcherHome,
  configPath: path.join(codexHome, 'config.toml'),
  authPath: path.join(codexHome, 'auth.json'),
  profilesPath: path.join(switcherHome, 'profiles.json'),
  statePath: path.join(switcherHome, 'state.json'),
  backupRoot: path.join(codexHome, 'backups', 'account-switcher')
};
