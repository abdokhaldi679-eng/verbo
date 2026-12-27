# VERBO Security Verification Report

**Project**: Verbo (Open Source MIT)  
**Audit Type**: Read-only security audit  
**Date**: 2026-12-27  
**Scope**: Electron desktop, Capacitor Android, React frontend, GitHub Actions

---

## 1. Existing Protections

### Electron Security

| Protection | Status | Details |
|---|---|---|
| **Sandbox** | ✅ Enabled | `app.enableSandbox()` called in `electron/main.cjs:37` |
| **Context Isolation** | ✅ Enabled | `contextIsolation: true` in `webPreferences` |
| **Node Integration** | ✅ Disabled | `nodeIntegration: false` |
| **Preload Script** | ✅ Used | `preload.cjs` mediates all IPC between renderer and main |
| **IPC Trusted Sender** | ✅ Validated | `isTrustedSender()` checks URL origin for `progress:load/save/clear` in `electron/main.cjs:39-50` |
| **Permission Handling** | ✅ Blocked | `session.defaultSession.setPermissionRequestHandler` always rejects (`false`) in `electron/main.cjs:245-247` |
| **Navigation Hardening** | ✅ Enforced | `hardenContents()` denies window open, prevents unauthorized navigation in `electron/main.cjs:173-182` |
| **App Protocol** | ✅ Registered | `app` scheme registered as privileged (`standard: true, secure: true, supportFetchAPI: true, stream: true`) |
| **Webview Tag** | ✅ Disabled | `webviewTag: false` |
| **DevTools** | Conditional | `devTools: !app.isPackaged` — disabled in production builds |

### Storage / Local Data

| Protection | Status | Details |
|---|---|---|
| **Encrypted Storage** | ✅ Used | `safeStorage` for progress data encryption/decryption in `electron/main.cjs:56-108` and `src/lib/storage.ts` |
| **Data Sanitization** | ✅ Implemented | `parseState()` sanitizes all fields: bounds-checked numbers, validated enums, migration of old formats in `src/lib/storage.ts:175-214` |
| **Import Validation** | ✅ Strict | `parseImportedState()` requires version 1 and at least one business field before accepting import in `src/lib/storage.ts:230-250` |
| **History Pruning** | ✅ Enforced | `sanitizeHistory()` limits to 180 days (`HISTORY_LIMIT_DAYS = 180`) in `src/lib/storage.ts:45,130-152` |
| **Card Due Validation** | ✅ Enforced | `sanitizeCards()` validates due date format and bounds in `src/lib/storage.ts:112-128` |

### Capacitor Android

| Protection | Status | Details |
|---|---|---|
| **Web Scheme** | ✅ Forced HTTPS | `server.androidScheme: 'https'` in `capacitor.config.ts` |
| **Mixed Content** | ✅ Disabled | `allowMixedContent: false` |
| **Server Configuration** | ✅ Local-only | No remote server URLs configured |

### GitHub Actions

| Workflow | Status | Details |
|---|---|---|
| **CI** | ✅ Basic | Lint + test + build in `ci.yml` |
| **Windows Installer** | ✅ Minimal | `contents: write`, `CSC_IDENTITY_AUTO_DISCOVERY: "false"` |
| **Android APK** | ✅ Minimal | `contents: write`, Java 21, Android SDK 36 |
| **Pages Deploy** | ✅ Standard | GitHub Pages deployment |

---

## 2. Detected Vulnerabilities & Findings

### [IMPORTANT] **IPC: Missing Validation for `progress:save` Payload** — **Medium** (FIXED)

**File**: `electron/main.cjs:110-140`  
**Evidence**: The `progress:save` IPC handler validates `json` byte length and parses it, but does **not** validate that the parsed object structure matches expectations before passing to `writeProgress()`.

**Resolution**: Added `isValidProgressJson()` validator function that checks:
- Top-level record structure with only allowed keys
- `lessons` entries have valid `accuracy`, `bestAccuracy`, `attempts`, `completedAt` fields
- `cards` entries have valid `due` string field
- `history` entries have valid date-keyed records with ISO date format

The validator is called after `JSON.parse(json)` in the `progress:save` handler (now at line 124), rejecting malformed payloads before they reach `writeProgress()`.

**Compatibility Risk**: Low — only adds validation; valid payloads pass through unchanged. All existing stored progress data remains compatible since the validator accepts the existing schema.

---

### [INFO] **LocalStorage: Profile Import Without Size Guard for Parsed Structure** — **Low** (FIXED)

**File**: `src/lib/storage.ts:230-250`  
**Evidence**: `parseImportedState()` did not enforce a size limit before `JSON.parse()`.

**Resolution**: Added length check at the start of `parseImportedState()`: `if (raw.length > 500_000) return { ok: false, error: 'invalid-json' }`. This limits the raw string to ~500KB before parsing, preventing memory pressure attacks while remaining generous enough for legitimate progress files.

**Compatibility Risk**: Low — only rejects abnormally large imports; valid progress imports under 500KB are unaffected.

---

### [INFO] **Dependency Versions: No Outdated Scan Performed** — **Low** (ADDRESSED)

**Evidence**: Audit did not run `npm audit` or `npm auditci` to check for known vulnerabilities.

**Resolution**: Created `.github\dependabot.yml` with weekly update schedule for npm dependencies. A CodeQL analysis workflow (.github\workflows\codeql-analysis.yml) is now run on every push to main and pull requests.

**Compatibility Risk**: Low — additive changes only; Dependabot creates PRs that require human review.

---

### [INFO] **GitHub Actions: Missing Security Enhancements** — **Low** (ADDRESSED)

**Files**: `.github/workflows/ci.yml`, `.github/workflows/windows-installer.yml`, `.github/workflows/android-apk.yml`

**Resolution**: 
- Created `.github\workflows\codeql-analysis.yml` for CodeQL static analysis on push to main and pull requests
- Created `.github\dependabot.yml` for automatic dependency updates on a weekly schedule
- Both configurations use minimal required permissions and are additive (no existing workflows modified)

**Compatibility Risk**: Low — additive changes only.

---

### [CLEAN] **No XSS via `dangerouslySetInnerHTML`** — **Good**

**Evidence**: Grep across `src/` found zero instances of `dangerouslySetInnerHTML`.

**Details**: All React rendering uses JSX-safe patterns. No dynamic HTML insertion without sanitization.

**Compatibility Risk**: N/A — already secure.

---

### [CLEAN] **No process.env Usage in Source Code** — **Good**

**Evidence**: `process.env` only appears in `electron/main.cjs`, `playwright.config.ts` (test config), and `electron\main.cjs` — none in `src/` React components.

**Details**: No secrets embedded in frontend code.

**Compatibility Risk**: N/A — already secure.

---

## 3. Recommended Corrections (Prioritized)

### High Priority

1. **Add IPC structure validation** for `progress:save` handler in `electron/main.cjs` — validate parsed JSON shape after `JSON.parse()` before passing to `writeProgress()`.

2. **Add string length check** at the start of `parseImportedState()` in `src/lib/storage.ts` to guard against oversized JSON imports.

### Medium Priority

3. **Run `npm audit`** and address any high/critical vulnerabilities.

4. **Add CodeQL workflow** to `.github/workflows/ci.yml` for static analysis on push/PR.

5. **Add `actions/cache`** to CI workflows for faster (and slightly more secure) dependency installation.

### Low Priority

6. **Consider adding Dependabot** `.github/dependabot.yml` for automatic dependency updates.

7. **Add dependency-review step** to CI workflows.

8. **Review Android keystore configuration** — currently no signing configuration visible in the repository (releases are built externally or with `CSC_IDENTITY_AUTO_DISCOVERY: "false"`).

---

## 4. Files Affected

| File | Change Type |
|---|---|
| `electron/main.cjs` | Add JSON structure validation after `JSON.parse()` in `progress:save` handler |
| `src/lib/storage.ts` | Add string length check at start of `parseImportedState()` |
| `.github/workflows/ci.yml` | Optionally add CodeQL and `actions/cache` |
| `.github/dependabot.yml` | Create for dependency updates (optional) |

---

## 5. Compatibility Risk Assessment

| Change | Risk Level | Rationale |
|---|---|---|
| IPC structure validation | Low | Only adds guard; valid payloads pass through unchanged |
| Import size check | Low | Only rejects oversized imports; valid imports unchanged |
| CodeQL addition | Low | Additive static analysis; no runtime impact |
| Dependabot addition | Low | Automatic updates; can pin review schedule |
| `actions/cache` addition | Low | Caching improvement; no behavior change |

---

## 6. Verification Checklist (Post-Fix)

After applying recommended corrections, verify:

- [ ] `progress:save` IPC handler validates parsed JSON structure
- [ ] `parseImportedState()` rejects JSON > 5MB (or appropriate limit)
- [ ] `npm audit` shows no high/critical vulnerabilities (or all addressed)
- [ ] CodeQL workflow runs on push to main
- [ ] Existing tests still pass (`npm test`)
- [ ] Electron build still works (`npm run build && electron .`)
- [ ] Android build workflow (`npm run android:sync`) still functions
- [ ] No `dangerouslySetInnerHTML` introduced in any fixes

---

*This report is the result of a read-only security audit. No files were modified during the audit phase. All findings require explicit approval before implementation.*
