# Codex Account Switcher

Codex Account Switcher is a small Windows Electron app for switching between Codex API-key based accounts. It is designed for users who use Codex through compatible API relay endpoints and frequently need to change `~/.codex/config.toml` plus `~/.codex/auth.json`.

## Features

- Manage multiple Codex account profiles from a desktop UI.
- Import the currently active Codex configuration as a profile.
- Switch profiles with one click.
- Update `~/.codex/config.toml` and `~/.codex/auth.json` together.
- Automatically back up existing Codex config files before every switch.
- Mask API keys in the UI.
- Store saved API keys encrypted with Windows DPAPI for the current user.
- Build Windows `.exe` files with Electron Builder.

## Managed Files

The app reads and writes these Codex files:

```text
~/.codex/config.toml
~/.codex/auth.json
```

It manages these fields:

```toml
model_provider = "OpenAI"
model = "gpt-5.5"
review_model = "gpt-5.5"

[model_providers.OpenAI]
name = "OpenAI"
base_url = "https://your-relay.example"
wire_api = "responses"
requires_openai_auth = true
```

And this auth value:

```json
{
  "OPENAI_API_KEY": "..."
}
```

## Local Data

Profiles are stored here:

```text
~/.codex-account-switcher/profiles.json
```

Backups are created here:

```text
~/.codex/backups/account-switcher/
```

On Windows, profile API keys are encrypted using DPAPI through the current Windows user account. This means the stored key data is not portable to another Windows account without re-entering the key.

## Run From Source

```powershell
npm install
npm start
```

## Build EXE

```powershell
npm run dist
```

Generated files are written to:

```text
dist/
```

Current build outputs:

```text
dist/Codex Account Switcher 0.1.0.exe
dist/Codex Account Switcher Setup 0.1.0.exe
dist/win-unpacked/Codex Account Switcher.exe
```

## Project Structure

```text
src/
  main.js            Electron main process and IPC handlers
  preload.js         Safe renderer bridge
  paths.js           Codex and app storage paths
  secret-store.js    API key masking and encryption
  profile-store.js   Profile persistence and validation
  codex-config.js    Codex config/auth reading, backup, and switching

renderer/
  index.html         App UI shell
  styles.css         Desktop UI styling
  app.js             Renderer state and interactions

scripts/
  smoke-test.js      Temporary CODEX_HOME smoke test
```

## Verification

The project includes syntax checks and a smoke test:

```powershell
npm run check
npm run smoke
```

The smoke test uses a temporary `CODEX_HOME` under the workspace and does not touch the real `~/.codex` directory.

## Notes

- The first version fixes `wire_api` to `responses`, matching the current local Codex configuration used during development.
- The Windows build disables executable signing/resource editing to avoid downloading `winCodeSign` from GitHub in restricted network environments.
- Electron and Electron Builder binary downloads are configured to use npmmirror through project settings.

## License

Private/local utility. Add a license before publishing publicly.
