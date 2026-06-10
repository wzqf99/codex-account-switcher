const api = window.codexSwitcher;

const elements = {
  activeProfileLabel: document.querySelector('#activeProfileLabel'),
  applyButton: document.querySelector('#applyButton'),
  apiKeyInput: document.querySelector('#apiKeyInput'),
  backupSelect: document.querySelector('#backupSelect'),
  baseUrlInput: document.querySelector('#baseUrlInput'),
  currentBaseUrl: document.querySelector('#currentBaseUrl'),
  currentKey: document.querySelector('#currentKey'),
  currentModel: document.querySelector('#currentModel'),
  currentProvider: document.querySelector('#currentProvider'),
  currentTitle: document.querySelector('#currentTitle'),
  deactivateButton: document.querySelector('#deactivateButton'),
  deleteButton: document.querySelector('#deleteButton'),
  exportProfilesButton: document.querySelector('#exportProfilesButton'),
  form: document.querySelector('#profileForm'),
  formTitle: document.querySelector('#formTitle'),
  importCurrentButton: document.querySelector('#importCurrentButton'),
  modelInput: document.querySelector('#modelInput'),
  nameInput: document.querySelector('#nameInput'),
  newProfileButton: document.querySelector('#newProfileButton'),
  pathText: document.querySelector('#pathText'),
  profileList: document.querySelector('#profileList'),
  providerIdInput: document.querySelector('#providerIdInput'),
  providerNameInput: document.querySelector('#providerNameInput'),
  providerPresetInput: document.querySelector('#providerPresetInput'),
  refreshButton: document.querySelector('#refreshButton'),
  requiresAuthInput: document.querySelector('#requiresAuthInput'),
  restoreBackupButton: document.querySelector('#restoreBackupButton'),
  reviewModelInput: document.querySelector('#reviewModelInput'),
  statusText: document.querySelector('#statusText'),
  wireApiInput: document.querySelector('#wireApiInput')
};

let state = null;
let selectedProfileName = null;

const PROVIDER_PRESETS = {
  custom: {
    providerId: '',
    providerName: '',
    baseUrl: '',
    wireApi: 'responses',
    model: '',
    reviewModel: ''
  },
  openai: {
    providerId: 'OpenAI',
    providerName: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    wireApi: 'responses',
    model: 'gpt-5.5',
    reviewModel: 'gpt-5.5'
  },
  deepseek: {
    providerId: 'DeepSeek',
    providerName: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    wireApi: 'chat',
    model: 'deepseek-v4-pro',
    reviewModel: 'deepseek-v4-pro'
  },
  xiaomi: {
    providerId: 'Xiaomi',
    providerName: 'Xiaomi',
    baseUrl: 'https://api.xiaomimimo.com/v1',
    wireApi: 'responses',
    model: 'MiMo-V2-Pro',
    reviewModel: 'MiMo-V2-Pro'
  }
};

function setBusy(isBusy) {
  for (const button of document.querySelectorAll('button')) {
    button.disabled = isBusy;
  }
}

function setStatus(message, isError = false) {
  elements.statusText.textContent = message;
  elements.statusText.style.color = isError ? 'var(--danger)' : 'var(--muted)';
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function formatDateTime(date = new Date()) {
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join('-') + ' ' + [
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join('-');
}

function formatBackupTime(value, fallback) {
  const date = value ? new Date(value) : null;

  if (!date || Number.isNaN(date.getTime())) {
    return fallback || '-';
  }

  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join('-') + ' ' + [
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join(':');
}

function profileByName(name) {
  return state?.profiles.find(profile => profile.name === name) || null;
}

function detectPreset(profile) {
  for (const [key, preset] of Object.entries(PROVIDER_PRESETS)) {
    if (key !== 'custom' && profile.providerId === preset.providerId) {
      return key;
    }
  }

  return 'custom';
}

function applyProviderPreset(key) {
  const preset = PROVIDER_PRESETS[key] || PROVIDER_PRESETS.custom;

  if (preset.providerId) {
    elements.providerIdInput.value = preset.providerId;
  }

  if (preset.providerName) {
    elements.providerNameInput.value = preset.providerName;
  }

  if (preset.baseUrl) {
    elements.baseUrlInput.value = preset.baseUrl;
  }

  elements.wireApiInput.value = preset.wireApi || 'responses';

  if (preset.model) {
    elements.modelInput.value = preset.model;
  }

  if (preset.reviewModel) {
    elements.reviewModelInput.value = preset.reviewModel;
  }
}

function clearForm() {
  selectedProfileName = null;
  const generatedName = formatDateTime();

  elements.formTitle.textContent = '新建档案';
  elements.nameInput.disabled = false;
  elements.nameInput.value = generatedName;
  elements.nameInput.focus();
  elements.nameInput.setSelectionRange(0, 0);
  elements.providerIdInput.value = state?.current.providerId || 'OpenAI';
  elements.providerNameInput.value = state?.current.providerName || 'OpenAI';
  elements.baseUrlInput.value = state?.current.baseUrl || '';
  elements.wireApiInput.value = state?.current.wireApi || 'responses';
  elements.modelInput.value = state?.current.model || 'gpt-5.5';
  elements.reviewModelInput.value = state?.current.reviewModel || state?.current.model || 'gpt-5.5';
  elements.apiKeyInput.value = '';
  elements.requiresAuthInput.checked = state?.current.requiresOpenAIAuth !== false;
  elements.providerPresetInput.value = detectPreset({
    providerId: elements.providerIdInput.value
  });
  renderProfiles();
  updateActionState();
}

function fillForm(profile) {
  selectedProfileName = profile.name;
  elements.formTitle.textContent = profile.name;
  elements.nameInput.disabled = true;
  elements.nameInput.value = profile.name;
  elements.providerPresetInput.value = detectPreset(profile);
  elements.providerIdInput.value = profile.providerId;
  elements.providerNameInput.value = profile.providerName || profile.providerId;
  elements.baseUrlInput.value = profile.baseUrl;
  elements.wireApiInput.value = profile.wireApi || 'responses';
  elements.modelInput.value = profile.model;
  elements.reviewModelInput.value = profile.reviewModel || profile.model;
  elements.apiKeyInput.value = '';
  elements.requiresAuthInput.checked = profile.requiresOpenAIAuth !== false;
  renderProfiles();
  updateActionState();
}

function formPayload() {
  return {
    name: elements.nameInput.value.trim(),
    providerId: elements.providerIdInput.value.trim(),
    providerName: elements.providerNameInput.value.trim(),
    baseUrl: elements.baseUrlInput.value.trim(),
    wireApi: elements.wireApiInput.value,
    model: elements.modelInput.value.trim(),
    reviewModel: elements.reviewModelInput.value.trim() || elements.modelInput.value.trim(),
    apiKey: elements.apiKeyInput.value.trim(),
    requiresOpenAIAuth: elements.requiresAuthInput.checked
  };
}

function updateActionState() {
  const hasSelection = Boolean(selectedProfileName);

  elements.applyButton.disabled = !hasSelection;
  elements.deactivateButton.disabled = !hasSelection;
  elements.deleteButton.disabled = !hasSelection;
  elements.restoreBackupButton.disabled = !elements.backupSelect.value;
  elements.exportProfilesButton.disabled = !state?.profiles.length;
}

function renderCurrent() {
  const current = state.current;
  const active = current.activeProfile || '未匹配档案';

  elements.activeProfileLabel.textContent = active;
  elements.currentTitle.textContent = active;
  elements.currentProvider.textContent = current.providerId || '-';
  elements.currentBaseUrl.textContent = current.baseUrl || '-';
  elements.currentModel.textContent = current.model || '-';
  elements.currentKey.textContent = current.maskedApiKey || '未设置';
  elements.pathText.textContent = current.hasConfig && current.hasAuth ? 'config.toml / auth.json' : '配置不完整';
}

function renderProfiles() {
  elements.profileList.replaceChildren();

  if (!state.profiles.length) {
    const empty = document.createElement('div');
    empty.className = 'profile-item';
    empty.innerHTML = '<div class="profile-name">暂无档案</div><div class="profile-meta">可从当前 Codex 导入</div>';
    elements.profileList.appendChild(empty);
    return;
  }

  for (const profile of state.profiles) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'profile-item';

    if (profile.name === selectedProfileName) {
      item.classList.add('selected');
    }

    if (profile.name === state.current.activeProfile) {
      item.classList.add('active');
    }

    item.innerHTML = `
      <div class="profile-name">
        <span>${escapeHtml(profile.name)}</span>
        <span>${escapeHtml(profile.maskedApiKey)}</span>
      </div>
      <div class="profile-meta">${escapeHtml(profile.providerId)} · ${escapeHtml(profile.model)}</div>
      <div class="profile-meta">${escapeHtml(profile.baseUrl)}</div>
    `;
    item.addEventListener('click', () => fillForm(profile));
    elements.profileList.appendChild(item);
  }
}

function renderBackups() {
  elements.backupSelect.replaceChildren();

  if (!state.backups?.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = '暂无备份';
    elements.backupSelect.appendChild(option);
    return;
  }

  for (const backup of state.backups) {
    const option = document.createElement('option');
    const profileName = backup.profileName || '未记录档案';

    option.value = backup.backupDir;
    option.textContent = `${formatBackupTime(backup.createdAt, backup.name)} · ${profileName}`;
    elements.backupSelect.appendChild(option);
  }
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

async function refresh(keepSelection = true) {
  const previousSelection = selectedProfileName;
  state = await api.getState();
  renderCurrent();
  renderBackups();

  if (keepSelection && previousSelection && profileByName(previousSelection)) {
    fillForm(profileByName(previousSelection));
  } else if (!selectedProfileName) {
    clearForm();
  } else if (profileByName(selectedProfileName)) {
    fillForm(profileByName(selectedProfileName));
  } else {
    clearForm();
  }

  renderProfiles();
  updateActionState();
}

async function runAction(action, successMessage) {
  setBusy(true);

  try {
    const result = await action();
    await refresh(true);
    setStatus(typeof successMessage === 'function' ? successMessage(result) : successMessage);
    return result;
  } catch (error) {
    setStatus(error.message || String(error), true);
    return null;
  } finally {
    setBusy(false);
  }
}

function confirmApply(profile) {
  return window.confirm([
    `确认切换到账号「${profile.name}」？`,
    '',
    `Provider: ${profile.providerId}`,
    `Base URL: ${profile.baseUrl}`,
    `Model: ${profile.model}`,
    `Key: ${profile.maskedApiKey}`,
    '',
    '切换前会自动备份当前 config.toml 和 auth.json。'
  ].join('\n'));
}

elements.newProfileButton.addEventListener('click', () => {
  clearForm();
  setStatus('新建档案');
});

elements.refreshButton.addEventListener('click', () => {
  runAction(() => refresh(true), '已刷新');
});

elements.exportProfilesButton.addEventListener('click', () => {
  runAction(
    () => api.exportVisibleProfiles(),
    result => result.canceled ? '已取消导出' : `已导出 ${result.count} 个档案：${result.filePath}`
  );
});

elements.backupSelect.addEventListener('change', updateActionState);

elements.providerPresetInput.addEventListener('change', () => {
  applyProviderPreset(elements.providerPresetInput.value);
});

elements.form.addEventListener('submit', event => {
  event.preventDefault();
  const payload = formPayload();

  runAction(
    () => api.saveProfile(payload),
    `已保存：${payload.name}`
  );
});

elements.deactivateButton.addEventListener('click', () => {
  if (!selectedProfileName) {
    return;
  }

  const name = selectedProfileName;

  if (!window.confirm(`将档案「${name}」设为失效？\n\n失效后不会显示在左侧列表，但不会删除保存的数据。`)) {
    return;
  }

  runAction(
    () => api.deactivateProfile(name),
    `已失效：${name}`
  ).then(() => {
    selectedProfileName = null;
  });
});

elements.deleteButton.addEventListener('click', () => {
  if (!selectedProfileName) {
    return;
  }

  const name = selectedProfileName;

  if (!window.confirm(`删除档案「${name}」？`)) {
    return;
  }

  runAction(
    () => api.deleteProfile(name),
    `已删除：${name}`
  ).then(() => {
    clearForm();
  });
});

elements.applyButton.addEventListener('click', () => {
  if (!selectedProfileName) {
    return;
  }

  const profile = profileByName(selectedProfileName);

  if (!profile || !confirmApply(profile)) {
    return;
  }

  runAction(
    () => api.applyProfile(profile.name),
    result => `已切换到 ${profile.name}，备份：${result.backupDir}`
  );
});

elements.restoreBackupButton.addEventListener('click', () => {
  const backupDir = elements.backupSelect.value;
  const backupLabel = elements.backupSelect.selectedOptions[0]?.textContent || backupDir;

  if (!backupDir) {
    return;
  }

  if (!window.confirm(`确认恢复这个备份？\n\n${backupLabel}\n\n恢复前会再备份当前配置。`)) {
    return;
  }

  runAction(
    () => api.restoreBackup(backupDir),
    result => `已恢复备份，当前配置安全备份在：${result.safetyBackupDir}`
  );
});

elements.importCurrentButton.addEventListener('click', () => {
  const name = elements.nameInput.value.trim();

  if (!name) {
    setStatus('请先填写档案名。', true);
    elements.nameInput.focus();
    return;
  }

  runAction(
    () => api.importCurrentProfile(name),
    `已导入当前 Codex：${name}`
  );
});

refresh(false).catch(error => {
  setStatus(error.message || String(error), true);
});
