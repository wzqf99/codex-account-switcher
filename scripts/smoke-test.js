const fs = require('fs');
const path = require('path');

const workspaceRoot = path.resolve(__dirname, '..', '..', '..');
const smokeRoot = path.join(workspaceRoot, 'work', `switcher-smoke-${Date.now()}`);
const codexHome = path.join(smokeRoot, 'codex');
const switcherHome = path.join(smokeRoot, 'switcher');

fs.mkdirSync(codexHome, { recursive: true });
fs.mkdirSync(switcherHome, { recursive: true });

process.env.CODEX_HOME = codexHome;
process.env.CODEX_SWITCHER_HOME = switcherHome;

const { applyProfile, getCurrentCodexProfile } = require('../src/codex-config');
const { getProfileWithSecret, listProfiles, saveProfile } = require('../src/profile-store');

fs.writeFileSync(
  path.join(codexHome, 'config.toml'),
  [
    'model_provider = "OpenAI"',
    'model = "old"',
    'review_model = "old"',
    '',
    '[model_providers.OpenAI]',
    'name = "OpenAI"',
    'base_url = "https://old.example/v1"',
    'wire_api = "responses"',
    'requires_openai_auth = true',
    ''
  ].join('\n'),
  'utf8'
);

fs.writeFileSync(
  path.join(codexHome, 'auth.json'),
  `${JSON.stringify({ OPENAI_API_KEY: 'test-key-oldsecret' }, null, 2)}\n`,
  'utf8'
);

(async () => {
  await saveProfile({
    name: 'test',
    providerId: 'OpenAI',
    providerName: 'OpenAI',
    baseUrl: 'https://new.example/v1',
    wireApi: 'responses',
    model: 'gpt-test',
    reviewModel: 'gpt-test-review',
    apiKey: 'test-key-newsecret',
    requiresOpenAIAuth: true
  });

  const profile = await getProfileWithSecret('test');
  const backup = applyProfile(profile);
  const current = getCurrentCodexProfile();
  const profiles = await listProfiles();

  if (current.baseUrl !== 'https://new.example/v1') {
    throw new Error(`Unexpected base URL: ${current.baseUrl}`);
  }

  if (current.model !== 'gpt-test') {
    throw new Error(`Unexpected model: ${current.model}`);
  }

  if (current.maskedApiKey !== 'tes...cret') {
    throw new Error(`Unexpected key mask: ${current.maskedApiKey}`);
  }

  if (profiles[0].maskedApiKey !== 'tes...cret') {
    throw new Error(`Unexpected stored key mask: ${profiles[0].maskedApiKey}`);
  }

  if (!backup.copied.length) {
    throw new Error('Expected config/auth backups to be created.');
  }

  console.log(`smoke ok ${current.providerId} ${current.model} ${current.maskedApiKey}`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
