const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  authPath,
  backupRoot,
  codexHome,
  configPath
} = require('./paths');
const { maskSecret } = require('./secret-store');

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeLineEndings(text) {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function quoteToml(value) {
  return JSON.stringify(String(value || ''));
}

function parseTomlValue(rawValue) {
  const value = String(rawValue || '').trim();

  if (value === 'true') {
    return true;
  }

  if (value === 'false') {
    return false;
  }

  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    if (value.startsWith('"')) {
      try {
        return JSON.parse(value);
      } catch {
        return value.slice(1, -1);
      }
    }

    return value.slice(1, -1);
  }

  return value;
}

function parseKeyValues(lines) {
  const result = {};

  for (const line of lines) {
    const match = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*(.*?)\s*(?:#.*)?$/);

    if (match) {
      result[match[1]] = parseTomlValue(match[2]);
    }
  }

  return result;
}

function splitLines(text) {
  return normalizeLineEndings(text).split('\n');
}

function firstSectionIndex(lines) {
  const index = lines.findIndex(line => /^\s*\[/.test(line));
  return index === -1 ? lines.length : index;
}

function setTopLevelKey(text, key, tomlValue) {
  const lines = splitLines(text);
  const limit = firstSectionIndex(lines);
  const pattern = new RegExp(`^\\s*${escapeRegExp(key)}\\s*=`);

  for (let i = 0; i < limit; i += 1) {
    if (pattern.test(lines[i])) {
      lines[i] = `${key} = ${tomlValue}`;
      return lines.join('\n');
    }
  }

  lines.splice(limit, 0, `${key} = ${tomlValue}`);
  return lines.join('\n');
}

function findSectionRange(lines, header) {
  const headerPattern = new RegExp(`^\\s*\\[${escapeRegExp(header)}\\]\\s*$`);
  const start = lines.findIndex(line => headerPattern.test(line));

  if (start === -1) {
    return null;
  }

  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\s*\[/.test(lines[i])) {
      end = i;
      break;
    }
  }

  return { start, end };
}

function upsertSection(text, header, entries) {
  const lines = splitLines(text);
  const range = findSectionRange(lines, header);
  const entryMap = new Map(entries.map(([key, value]) => [key, value]));

  if (!range) {
    const appendLines = [];

    if (lines.length && lines[lines.length - 1].trim()) {
      appendLines.push('');
    }

    appendLines.push(`[${header}]`);
    for (const [key, value] of entries) {
      appendLines.push(`${key} = ${value}`);
    }

    return lines.concat(appendLines).join('\n');
  }

  const seen = new Set();
  const keyPattern = /^\s*([A-Za-z0-9_-]+)\s*=/;

  for (let i = range.start + 1; i < range.end; i += 1) {
    const match = lines[i].match(keyPattern);

    if (match && entryMap.has(match[1])) {
      lines[i] = `${match[1]} = ${entryMap.get(match[1])}`;
      seen.add(match[1]);
    }
  }

  const missing = entries.filter(([key]) => !seen.has(key));
  lines.splice(range.end, 0, ...missing.map(([key, value]) => `${key} = ${value}`));

  return lines.join('\n');
}

function readAuth() {
  if (!fs.existsSync(authPath)) {
    return {};
  }

  const raw = fs.readFileSync(authPath, 'utf8').trim();

  if (!raw) {
    return {};
  }

  return JSON.parse(raw);
}

function writeAuthApiKey(apiKey) {
  fs.mkdirSync(codexHome, { recursive: true });
  const auth = readAuth();

  auth.OPENAI_API_KEY = apiKey;
  fs.writeFileSync(authPath, `${JSON.stringify(auth, null, 2)}${os.EOL}`, 'utf8');
}

function readConfigText() {
  if (!fs.existsSync(configPath)) {
    return '';
  }

  return fs.readFileSync(configPath, 'utf8');
}

function parseConfig(text) {
  const lines = splitLines(text);
  const topLevel = parseKeyValues(lines.slice(0, firstSectionIndex(lines)));
  const providerId = topLevel.model_provider || 'OpenAI';
  const providerRange = findSectionRange(lines, `model_providers.${providerId}`);
  const provider = providerRange ? parseKeyValues(lines.slice(providerRange.start + 1, providerRange.end)) : {};

  return {
    providerId,
    providerName: provider.name || providerId,
    baseUrl: provider.base_url || '',
    wireApi: provider.wire_api || 'responses',
    model: topLevel.model || '',
    reviewModel: topLevel.review_model || topLevel.model || '',
    requiresOpenAIAuth: provider.requires_openai_auth !== false
  };
}

function getCurrentCodexProfile() {
  const configText = readConfigText();
  const config = parseConfig(configText);
  const auth = readAuth();
  const apiKey = auth.OPENAI_API_KEY || '';

  return {
    ...config,
    apiKey,
    maskedApiKey: maskSecret(apiKey),
    hasConfig: fs.existsSync(configPath),
    hasAuth: fs.existsSync(authPath)
  };
}

function formatStamp(date = new Date()) {
  const pad = value => String(value).padStart(2, '0');

  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join('') + '-' + [
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join('');
}

function backupCodexFiles(meta = {}) {
  const backupDir = path.join(backupRoot, formatStamp());
  fs.mkdirSync(backupDir, { recursive: true });

  const copied = [];

  for (const sourcePath of [configPath, authPath]) {
    if (fs.existsSync(sourcePath)) {
      const targetPath = path.join(backupDir, path.basename(sourcePath));
      fs.copyFileSync(sourcePath, targetPath);
      copied.push(targetPath);
    }
  }

  fs.writeFileSync(path.join(backupDir, 'meta.json'), `${JSON.stringify({
    createdAt: new Date().toISOString(),
    profileName: meta.profileName || '',
    action: meta.action || 'backup'
  }, null, 2)}${os.EOL}`, 'utf8');

  return {
    backupDir,
    copied
  };
}

function readBackupMeta(backupDir) {
  const metaPath = path.join(backupDir, 'meta.json');

  if (!fs.existsSync(metaPath)) {
    return {};
  }

  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    return {};
  }
}

function listBackups() {
  if (!fs.existsSync(backupRoot)) {
    return [];
  }

  return fs.readdirSync(backupRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => {
      const backupDir = path.join(backupRoot, entry.name);
      const configBackupPath = path.join(backupDir, 'config.toml');
      const authBackupPath = path.join(backupDir, 'auth.json');
      const stat = fs.statSync(backupDir);
      const meta = readBackupMeta(backupDir);

      return {
        name: entry.name,
        backupDir,
        createdAt: meta.createdAt || stat.mtime.toISOString(),
        profileName: meta.profileName || '',
        action: meta.action || 'backup',
        hasConfig: fs.existsSync(configBackupPath),
        hasAuth: fs.existsSync(authBackupPath)
      };
    })
    .sort((a, b) => b.name.localeCompare(a.name));
}

function assertBackupDir(backupDir) {
  const resolvedRoot = path.resolve(backupRoot);
  const resolvedBackupDir = path.resolve(String(backupDir || ''));

  if (!resolvedBackupDir.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error('备份路径不在 account-switcher 备份目录中。');
  }

  if (!fs.existsSync(resolvedBackupDir) || !fs.statSync(resolvedBackupDir).isDirectory()) {
    throw new Error('找不到要恢复的备份。');
  }

  return resolvedBackupDir;
}

function restoreBackup(backupDir) {
  const resolvedBackupDir = assertBackupDir(backupDir);
  const safetyBackup = backupCodexFiles({ action: 'before-restore', profileName: '恢复前配置' });
  const restored = [];

  for (const filename of ['config.toml', 'auth.json']) {
    const sourcePath = path.join(resolvedBackupDir, filename);

    if (fs.existsSync(sourcePath)) {
      const targetPath = filename === 'config.toml' ? configPath : authPath;
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.copyFileSync(sourcePath, targetPath);
      restored.push(targetPath);
    }
  }

  if (!restored.length) {
    throw new Error('该备份中没有 config.toml 或 auth.json。');
  }

  return {
    restored,
    safetyBackupDir: safetyBackup.backupDir
  };
}

function updateConfigForProfile(profile) {
  fs.mkdirSync(codexHome, { recursive: true });

  let text = readConfigText();

  if (!text.trim()) {
    text = [
      'model_provider = "OpenAI"',
      'model = ""',
      'review_model = ""',
      '',
      '[model_providers.OpenAI]',
      'name = "OpenAI"',
      'base_url = ""',
      'wire_api = "responses"',
      'requires_openai_auth = true',
      ''
    ].join('\n');
  }

  text = setTopLevelKey(text, 'model_provider', quoteToml(profile.providerId));
  text = setTopLevelKey(text, 'model', quoteToml(profile.model));
  text = setTopLevelKey(text, 'review_model', quoteToml(profile.reviewModel || profile.model));
  text = upsertSection(text, `model_providers.${profile.providerId}`, [
    ['name', quoteToml(profile.providerName || profile.providerId)],
    ['base_url', quoteToml(profile.baseUrl)],
    ['wire_api', quoteToml(profile.wireApi || 'responses')],
    ['requires_openai_auth', profile.requiresOpenAIAuth === false ? 'false' : 'true']
  ]);

  fs.writeFileSync(configPath, `${normalizeLineEndings(text).replace(/\n*$/, '')}${os.EOL}`, 'utf8');
}

function applyProfile(profile) {
  const backup = backupCodexFiles({ action: 'before-apply', profileName: profile.name });

  updateConfigForProfile(profile);
  writeAuthApiKey(profile.apiKey);

  return backup;
}

function getPathInfo() {
  return {
    codexHome: path.normalize(codexHome),
    configPath: path.normalize(configPath),
    authPath: path.normalize(authPath),
    backupRoot: path.normalize(backupRoot)
  };
}

module.exports = {
  applyProfile,
  getCurrentCodexProfile,
  getPathInfo,
  listBackups,
  restoreBackup
};
