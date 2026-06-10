const fs = require('fs');
const path = require('path');
const { profilesPath, switcherHome } = require('./paths');
const { decryptSecret, encryptSecret, maskSecret } = require('./secret-store');

function ensureSwitcherHome() {
  fs.mkdirSync(switcherHome, { recursive: true });
}

function readStore() {
  ensureSwitcherHome();

  if (!fs.existsSync(profilesPath)) {
    return { version: 1, profiles: [] };
  }

  const raw = fs.readFileSync(profilesPath, 'utf8');
  const parsed = JSON.parse(raw || '{}');

  return {
    version: parsed.version || 1,
    profiles: Array.isArray(parsed.profiles) ? parsed.profiles : []
  };
}

function writeStore(store) {
  ensureSwitcherHome();
  const tmpPath = `${profilesPath}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, profilesPath);
}

function assertProfileInput(input, options = {}) {
  const name = String(input.name || '').trim();
  const providerId = String(input.providerId || '').trim();
  const baseUrl = String(input.baseUrl || '').trim();
  const model = String(input.model || '').trim();

  if (!name) {
    throw new Error('请填写档案名。');
  }

  if (!/^[A-Za-z0-9_-]+$/.test(providerId)) {
    throw new Error('Provider ID 只能包含字母、数字、下划线或连字符。');
  }

  if (!baseUrl) {
    throw new Error('请填写 Base URL。');
  }

  try {
    new URL(baseUrl);
  } catch {
    throw new Error('Base URL 不是有效 URL。');
  }

  if (!model) {
    throw new Error('请填写模型名。');
  }

  const wireApi = String(input.wireApi || 'responses').trim();
  if (!['responses', 'chat'].includes(wireApi)) {
    throw new Error('wire_api 只能是 responses 或 chat。');
  }

  if (options.requireApiKey && !String(input.apiKey || '').trim()) {
    throw new Error('新增档案需要填写 API key。');
  }
}

async function toPublicProfile(profile) {
  let maskedApiKey = '未设置';

  try {
    maskedApiKey = maskSecret(await decryptSecret(profile.encryptedApiKey));
  } catch {
    maskedApiKey = '无法解密';
  }

  return {
    name: profile.name,
    providerId: profile.providerId,
    providerName: profile.providerName,
    baseUrl: profile.baseUrl,
    wireApi: profile.wireApi,
    model: profile.model,
    reviewModel: profile.reviewModel,
    requiresOpenAIAuth: profile.requiresOpenAIAuth,
    maskedApiKey,
    inactiveAt: profile.inactiveAt || null,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt
  };
}

async function listProfiles(options = {}) {
  const store = readStore();
  const profiles = options.includeInactive
    ? store.profiles
    : store.profiles.filter(profile => !profile.inactiveAt);
  return Promise.all(profiles.map(toPublicProfile));
}

async function exportVisibleProfiles() {
  const store = readStore();
  const visibleProfiles = store.profiles.filter(profile => !profile.inactiveAt);

  return Promise.all(visibleProfiles.map(async profile => ({
    url: profile.baseUrl,
    key: await decryptSecret(profile.encryptedApiKey)
  })));
}

function getRawProfile(name) {
  const store = readStore();
  return store.profiles.find(profile => profile.name === name) || null;
}

async function getProfileWithSecret(name) {
  const profile = getRawProfile(name);

  if (!profile || profile.inactiveAt) {
    throw new Error(`找不到可用账号档案：${name}`);
  }

  return {
    ...profile,
    apiKey: await decryptSecret(profile.encryptedApiKey)
  };
}

async function saveProfile(input) {
  const store = readStore();
  const now = new Date().toISOString();
  const existingIndex = store.profiles.findIndex(profile => profile.name === input.name);
  const existing = existingIndex >= 0 ? store.profiles[existingIndex] : null;

  assertProfileInput(input, { requireApiKey: !existing });

  const apiKey = String(input.apiKey || '').trim();
  const profile = {
    name: String(input.name || '').trim(),
    providerId: String(input.providerId || '').trim(),
    providerName: String(input.providerName || input.providerId || '').trim(),
    baseUrl: String(input.baseUrl || '').trim(),
    wireApi: String(input.wireApi || 'responses').trim(),
    model: String(input.model || '').trim(),
    reviewModel: String(input.reviewModel || input.model || '').trim(),
    requiresOpenAIAuth: Boolean(input.requiresOpenAIAuth),
    encryptedApiKey: apiKey ? await encryptSecret(apiKey) : existing.encryptedApiKey,
    inactiveAt: null,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now
  };

  if (existingIndex >= 0) {
    store.profiles[existingIndex] = profile;
  } else {
    store.profiles.push(profile);
  }

  store.profiles.sort((a, b) => a.name.localeCompare(b.name));
  writeStore(store);

  return toPublicProfile(profile);
}

function deleteProfile(name) {
  const store = readStore();
  const nextProfiles = store.profiles.filter(profile => profile.name !== name);

  if (nextProfiles.length === store.profiles.length) {
    throw new Error(`找不到账号档案：${name}`);
  }

  store.profiles = nextProfiles;
  writeStore(store);
}

function deactivateProfile(name) {
  const store = readStore();
  const profile = store.profiles.find(item => item.name === name);

  if (!profile) {
    throw new Error(`找不到账号档案：${name}`);
  }

  profile.inactiveAt = new Date().toISOString();
  profile.updatedAt = profile.inactiveAt;
  writeStore(store);
}

async function saveImportedProfile(input) {
  const profile = {
    name: input.name,
    providerId: input.providerId || 'OpenAI',
    providerName: input.providerName || input.providerId || 'OpenAI',
    baseUrl: input.baseUrl,
    wireApi: input.wireApi || 'responses',
    model: input.model,
    reviewModel: input.reviewModel || input.model,
    requiresOpenAIAuth: input.requiresOpenAIAuth !== false,
    apiKey: input.apiKey
  };

  return saveProfile(profile);
}

function getStorePathInfo() {
  return {
    profilesPath: path.normalize(profilesPath),
    switcherHome: path.normalize(switcherHome)
  };
}

module.exports = {
  deactivateProfile,
  deleteProfile,
  getProfileWithSecret,
  getRawProfile,
  getStorePathInfo,
  exportVisibleProfiles,
  listProfiles,
  readStore,
  saveImportedProfile,
  saveProfile
};
