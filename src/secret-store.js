const crypto = require('crypto');
const os = require('os');
const { spawn } = require('child_process');

function maskSecret(value) {
  if (!value) {
    return '未设置';
  }

  if (value.length <= 8) {
    return '****';
  }

  if (value.startsWith('sk-')) {
    return `sk-...${value.slice(-4)}`;
  }

  return `${value.slice(0, 3)}...${value.slice(-4)}`;
}

function runPowerShell(script, input) {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      script
    ], {
      windowsHide: true
    });

    let stdout = '';
    let stderr = '';

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      stdout += chunk;
    });
    child.stderr.on('data', chunk => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0) {
        resolve(stdout.trimEnd());
        return;
      }

      reject(new Error(stderr.trim() || `PowerShell exited with code ${code}`));
    });

    child.stdin.end(input, 'utf8');
  });
}

async function encryptWithDpapi(plainText) {
  const script = `
$plain = [Console]::In.ReadToEnd()
$secure = ConvertTo-SecureString -String $plain -AsPlainText -Force
ConvertFrom-SecureString -SecureString $secure
`;

  return runPowerShell(script, plainText);
}

async function decryptWithDpapi(cipherText) {
  const script = `
$encrypted = [Console]::In.ReadToEnd()
$secure = ConvertTo-SecureString -String $encrypted
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
`;

  return runPowerShell(script, cipherText);
}

function deriveFallbackKey(salt) {
  const user = os.userInfo().username;
  const material = `${user}@${os.hostname()}:codex-account-switcher`;
  return crypto.scryptSync(material, Buffer.from(salt, 'base64'), 32);
}

function encryptWithFallback(plainText) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(`${os.userInfo().username}@${os.hostname()}:codex-account-switcher`, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const value = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);

  return {
    kind: 'local-aes-gcm',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    value: value.toString('base64')
  };
}

function decryptWithFallback(secret) {
  const key = deriveFallbackKey(secret.salt);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(secret.iv, 'base64'));

  decipher.setAuthTag(Buffer.from(secret.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(secret.value, 'base64')),
    decipher.final()
  ]).toString('utf8');
}

async function encryptSecret(plainText) {
  if (!plainText) {
    return null;
  }

  if (process.platform === 'win32') {
    return {
      kind: 'win-dpapi',
      value: await encryptWithDpapi(plainText)
    };
  }

  return encryptWithFallback(plainText);
}

async function decryptSecret(secret) {
  if (!secret) {
    return '';
  }

  if (typeof secret === 'string') {
    return secret;
  }

  if (secret.kind === 'win-dpapi') {
    return decryptWithDpapi(secret.value);
  }

  if (secret.kind === 'local-aes-gcm') {
    return decryptWithFallback(secret);
  }

  throw new Error(`Unsupported secret type: ${secret.kind || 'unknown'}`);
}

module.exports = {
  decryptSecret,
  encryptSecret,
  maskSecret
};
