# Exam-Planner Optimization Plan

> Incremental, 6-phase plan. Each phase leaves the app fully functional.
> Vanilla JS only — no framework migration.

---

## Phase 1: Security Fixes (XSS) — Priority: P0

### What to change
Two innerHTML injection points where user-controlled strings are concatenated directly into HTML without escaping.

### Files to modify
- `src/app.js`

### Concrete implementation

**1a. Add an `escapeHtml` utility function (top of file, near `formatDate`):**
```js
function escapeHtml(str) {
  var div = document.createElement('div');
  div.appendChild(document.createTextNode(str));
  return div.innerHTML;
}
```
Or the faster string-replace version:
```js
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
```

**1b. Fix `render()` — line 468:**
Current (vulnerable):
```js
html += '<div class="task-name">' + task.task + '</div>' + detail + '</div>' + dur + ...
```
Fixed:
```js
var safeName = escapeHtml(task.task);
var safeDetail = task.detail ? '<div class="task-detail">' + escapeHtml(task.detail) + '</div>' : '';
var safeDur = task.duration ? '<span class="task-duration">' + escapeHtml(task.duration) + '</span>' : '';
html += '<div class="task-name">' + safeName + '</div>' + safeDetail + '</div>' + safeDur + ...
```
Also escape `task.id` in data attributes and button data-id attributes.

**1c. Fix `handleImportPlan()` — line 592:**
Current (vulnerable):
```js
html += '<div class="import-preview-phase-name">' + p.name + '（' + p.startMonth + '月-' + p.endMonth + '月）</div>';
// ... and modNames[j], mod.courseName, etc.
contentEl.innerHTML = html;
```
Fixed: wrap every interpolated value in `escapeHtml()`.

### Risk assessment
- **Risk: Low.** Pure additive — adds a utility function and wraps existing concatenations.
- **Testing:** Create a custom task with `<img src=x onerror=alert(1)>` as the name. Before fix: alert fires. After fix: text renders literally.

---

## Phase 2: var → let/const + Error Handling — Priority: P0

### What to change
1. Replace all `var` with `const` (for values that never reassigned) or `let` (for mutable bindings).
2. Add meaningful error handling to localStorage operations instead of silent `catch(e) {}`.

### Files to modify
- `src/app.js` (every function)

### Concrete implementation

**2a. Scope audit and replacement:**
- Module-level state: `var settings` → `const settings` (object is mutated, not reassigned), `var currentDate` → `let currentDate`, `var tasksData` → `let tasksData`, `var editingTaskId` → `let editingTaskId`, `var studyPlan` → `let studyPlan`.
- Function-local: most `var` in loops → `let`. For-loops using `var i` → `let i` (eliminates the IIFE wrappers in lines 475-479).
- `formatDate`, `formatDateCN`, `generateId` → parameters already fine, internal vars → `const`/`let`.

**2b. Error handling — `loadTasks` and `loadPlan`:**
```js
function loadTasks() {
  try {
    const s = localStorage.getItem('exam_planner_tasks');
    if (s) tasksData = JSON.parse(s);
  } catch (e) {
    console.error('Failed to load tasks:', e);
    tasksData = {};
    showToast('任务数据加载失败，已重置', 'error');
  }
}
```
Same pattern for `loadPlan`, `loadSettings`. `saveTasks` and `saveSettings` should also try-catch with user-visible toast on failure.

**2c. Remove IIFE wrappers in render():**
With `let` in for-loops, the IIFEs at lines 475-479 become unnecessary:
```js
// Before (with var + IIFE):
for (var i = 0; i < items.length; i++) { (function(el) { el.addEventListener('click', ...); })(items[i]); }

// After (with let):
for (let i = 0; i < items.length; i++) {
  items[i].addEventListener('click', function(e) { ... });
}
```

### Risk assessment
- **Risk: Medium.** Mechanical but touches every function. A missed `var` → `let` that should be `const` is cosmetic; a `let` → `const` that's later reassigned will throw.
- **Testing:** Run the app, navigate dates, add/edit/delete tasks, import plan, toggle settings. Every user flow must still work.

---

## Phase 3: Bug Fixes — Priority: P1

### 3a. Hardcoded task IDs → generated IDs

**Problem:** `daily_0` through `daily_7` are hardcoded in both `generateTasksFromPlan` and `generateDefaultTasks`. If a user adds a custom task and a generated task later collides, behavior is undefined.

**Fix:** Use a deterministic but collision-resistant ID scheme:
```js
function makeDailyId(dateStr, module, index) {
  return 'gen_' + dateStr + '_' + module + '_' + index;
}
```
Replace every `id: 'daily_0'` etc. with calls to `makeDailyId`. Custom tasks already use `generateId()` (timestamp + random), so no collision.

**Files:** `src/app.js` — `generateTasksFromPlan`, `generateDefaultTasks`, and anywhere IDs are referenced.

**Risk: Low.** IDs are only used for click-to-toggle and edit/delete. Changing the format doesn't break anything as long as the same ID is used consistently within a render cycle. **Must clear `exam_planner_tasks` from localStorage** (or migrate) since old data has `daily_*` IDs.

### 3b. settings.autoStart is a no-op

**Problem:** The toggle sets `settings.autoStart` and shows a toast, but never calls the Tauri autostart plugin.

**Fix:**
1. Add `tauri-plugin-autostart` to `Cargo.toml`:
   ```toml
   tauri-plugin-autostart = "2"
   ```
2. Add to `src-tauri/src/lib.rs`:
   ```rust
   use tauri_plugin_autostart::MacosLauncher;
   // in Builder:
   .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))
   ```
3. Add permission in `capabilities/default.json`:
   ```json
   "autostart:allow-enable", "autostart:allow-disable", "autostart:allow-is-enabled"
   ```
4. In `handleSettingChange` (JS):
   ```js
   case 'settingAutoStart':
     settings.autoStart = value;
     if (window.__TAURI_INTERNALS__) {
       window.__TAURI_INTERNALS__.invoke(
         value ? 'plugin:autostart|enable' : 'plugin:autostart|disable'
       );
     }
     break;
   ```

**Alternative (simpler, no new plugin):** Remove the toggle from the UI entirely and add a note "请在系统设置中配置开机自启". This avoids adding a Rust dependency for a minor feature.

**Risk: Low (removal) / Medium (plugin addition).** Adding the plugin requires Cargo build and capability config.

### 3c. settings.phase is ignored

**Problem:** The UI has a phase selector (basic/strengthen/sprint) but `getCurrentPhase()` at line 170 always uses the month-based logic from the imported plan. If no plan is imported, it returns `null` and the phase selector has no effect.

**Fix:** Two approaches:
- **If a plan is imported:** `getCurrentPhase` already works correctly from the plan's month ranges. The `settings.phase` selector is redundant. Remove it from the settings UI, or repurpose it as a display-only indicator showing which phase the current date falls into.
- **If no plan is imported (default):** Use `settings.phase` to determine which default task template to use. Add a mapping:
  ```js
  const phaseDefaults = {
    basic: { name: '基础阶段', taskFn: generateBasicTasks },
    strengthen: { name: '强化阶段', taskFn: generateStrengthenTasks },
    sprint: { name: '冲刺阶段', taskFn: generateSprintTasks }
  };
  ```
  Currently only `generateDefaultTasks` exists (which is the basic plan). Need to create `generateStrengthenTasks` and `generateSprintTasks` variants, or parameterize `generateDefaultTasks` by phase.

**Recommended approach:** Keep the selector but wire it. In `generateDailyTasks`, when no `studyPlan` exists, check `settings.phase` and branch:
```js
if (phase) {
  return generateTasksFromPlan(date, dayNum, weekday, phase);
}
// Use settings.phase to pick default template
return generateDefaultTasks(date, dayNum, weekday, settings.phase);
```
Pass `settings.phase` into `generateDefaultTasks` and adjust task generation logic per phase.

**Risk: Medium.** Requires creating additional task templates or parameterizing existing ones.

### 3d. Date navigation has no bounds

**Problem:** User can navigate infinitely into the past or future. Navigating before `startDate` shows "备考尚未开始" but still generates tasks (line 427: `getTasksForDate` calls `generateDailyTasks` which returns `[]` for dayNum < 1, but then persists the empty array).

**Fix:**
```js
// In prevDay handler:
document.getElementById('prevDay').addEventListener('click', function() {
  const minDate = new Date(settings.startDate);
  minDate.setDate(minDate.getDate() - 1); // Allow 1 day before start
  if (currentDate <= minDate) {
    showToast('已到最早日期');
    return;
  }
  currentDate.setDate(currentDate.getDate() - 1);
  render();
  updateLinks();
});
```
For forward navigation, optionally cap at today + 7 days (planning ahead is reasonable, but not years).

**Risk: Low.**

### 3e. updateLinks uses `new Date()` instead of `currentDate`

**Problem:** Line 193: `var now = new Date();` — the People's Daily link always shows today's paper, even when the user has navigated to a different date.

**Fix:** Change to use `currentDate`:
```js
function updateLinks() {
  const y = currentDate.getFullYear();
  const m = String(currentDate.getMonth() + 1).padStart(2, '0');
  const d = String(currentDate.getDate()).padStart(2, '0');
  // ... rest same
}
```

**Risk: Low.** Semantic improvement — when viewing yesterday's tasks, the link shows yesterday's paper.

### 3f. Code duplication — generateTasksFromPlan / generateDefaultTasks

**Problem:** Both functions have near-identical structures for each module (言语理解, 判断推理, etc.). ~180 lines of duplicated logic.

**Fix:** Extract a `buildTaskItem(id, module, task, detail, duration)` factory:
```js
function buildTaskItem(module, task, detail, duration, custom) {
  return { id: generateId(), module, task, detail, duration, completed: false, custom: !!custom };
}
```
Then both functions become data-driven: define an array of module configs, iterate to produce tasks. This also naturally fixes the hardcoded ID issue (3a) since IDs are generated at creation time.

**Risk: Medium.** Significant refactor of two large functions. Must preserve exact same task output for all date/phase combinations.

---

## Phase 4: Performance — Event Delegation — Priority: P2

### What to change
Currently `render()` rebinds click handlers on every call (lines 474-479). With event delegation, bind once on the container.

### Files to modify
- `src/app.js`

### Concrete implementation
In `DOMContentLoaded`, after elements exist:
```js
document.getElementById('taskList').addEventListener('click', function(e) {
  const actionBtn = e.target.closest('.btn-task-action');
  if (actionBtn) {
    e.stopPropagation();
    if (actionBtn.classList.contains('edit')) {
      openEditModal(actionBtn.dataset.id);
    } else if (actionBtn.classList.contains('delete')) {
      deleteTask(actionBtn.dataset.id);
    }
    return;
  }
  const taskItem = e.target.closest('.task-item');
  if (taskItem) {
    toggleTask(taskItem.dataset.id);
  }
});
```
Remove the per-render handler binding (lines 474-479). The `render()` function only sets `innerHTML`.

**Risk: Low.** `closest()` is well-supported. Behavior is identical.

---

## Phase 5: UX Improvements — Priority: P2

### 5a. Dark mode

**Files:** `src/styles.css`, `src/index.html`, `src/app.js`

**Implementation:**
Add dark-mode CSS variables:
```css
@media (prefers-color-scheme: dark) {
  :root {
    --bg-primary: #1e1e2e;
    --bg-secondary: #181825;
    --bg-hover: #313244;
    --text-primary: #cdd6f4;
    --text-secondary: #a6adc8;
    --text-muted: #585b70;
    --accent: #89b4fa;
    --accent-light: #1e2030;
    --accent-dark: #74c7ec;
    --success: #a6e3a1;
    --success-light: #1e2030;
    --danger: #f38ba8;
    --danger-light: #2a1520;
    --border: #313244;
    --shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  }
}
```
Add a manual toggle button (optional) or just follow system preference. The `prefers-color-scheme` media query requires zero JS.

**Risk: Low.** Purely additive CSS.

### 5b. Better plan parser feedback

**Problem:** When `parsePlan()` returns 0 phases, the user gets a generic error with no guidance.

**Fix:** Add validation feedback:
```js
function handleImportPlan() {
  const text = document.getElementById('importText').value.trim();
  if (!text) { showToast('请粘贴学习计划文本', 'error'); return; }

  const plan = parsePlan(text);
  if (!plan.phases || plan.phases.length === 0) {
    showToast('未找到阶段信息。格式示例：基础阶段（7月—8月）', 'error');
    return;
  }

  // Show phase count and module summary in preview
  let summary = '解析到 ' + plan.phases.length + ' 个阶段：';
  for (const p of plan.phases) {
    summary += '\n• ' + p.name + '（' + Object.keys(p.modules).length + '个模块）';
  }
  // ... render preview
}
```

**Risk: Low.**

---

## Phase 6: Developer Experience — Priority: P2

### 6a. Enable CSP

**File:** `src-tauri/tauri.conf.json`

Change `"csp": null` to a restrictive policy:
```json
"csp": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'"
```
`'unsafe-inline'` for styles is needed since CSS variables are set via class toggling, not inline styles (actually they aren't — check if any `element.style` is used). Lines 447 (`progressFill.style.width`) and 548 (`statusEl.style.color`) use inline styles, so `'unsafe-inline'` is required for now.

**Risk: Low.** If something breaks, the console will show CSP violations — easy to debug.

### 6b. Remove unused serde/serde_json from Cargo.toml

**File:** `src-tauri/Cargo.toml`

`serde` and `serde_json` are declared as dependencies but never used in `lib.rs` (no `#[derive(Serialize, Deserialize)]` anywhere). Remove them:
```toml
[dependencies]
tauri = { version = "2", features = [] }
tauri-plugin-shell = "2"
open = "5"
```

**Risk: Low.** Cargo will error if they're actually needed by a transitive import (they aren't here).

### 6c. Add ESLint + Prettier

**Files:** New config files at project root.

```bash
npm init @eslint/config  # or manually create
```

Minimal `.eslintrc.json`:
```json
{
  "env": { "browser": true, "es2020": true },
  "rules": {
    "no-var": "error",
    "prefer-const": "error",
    "no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }],
    "eqeqeq": "error"
  }
}
```

`.prettierrc`:
```json
{
  "singleQuote": true,
  "trailingComma": "none",
  "printWidth": 120
}
```

Add to `package.json` scripts:
```json
"lint": "eslint src/",
"format": "prettier --write src/"
```

**Risk: Low.** Dev-only, no runtime impact.

---

## Implementation Order & Dependencies

```
Phase 1 (XSS)          ← Do first, no dependencies
    ↓
Phase 2 (var/const)    ← Do second, touches same lines as Phase 1
    ↓
Phase 3a (task IDs)    ← Benefits from Phase 2's let/const
Phase 3b (autoStart)   ← Independent
Phase 3c (phase)       ← Independent
Phase 3d (date bounds) ← Independent
Phase 3e (updateLinks) ← Independent, trivial
Phase 3f (dedup)       ← Do last in Phase 3, depends on 3a
    ↓
Phase 4 (delegation)   ← Benefits from Phase 2's cleanup
    ↓
Phase 5a (dark mode)   ← Independent
Phase 5b (parser)      ← Independent
    ↓
Phase 6 (DX)           ← Independent, can be done anytime
```

**Recommended commit cadence:** One commit per phase (or sub-phase for Phase 3). Each commit leaves the app working.

---

## Effort Estimates

| Phase | Effort | Impact |
|-------|--------|--------|
| 1. XSS | ~30 min | Critical security |
| 2. var→let/const | ~45 min | Code quality |
| 3a. Task IDs | ~20 min | Bug fix |
| 3b. AutoStart | ~30 min (plugin) / ~5 min (remove) | Bug fix |
| 3c. Phase setting | ~60 min | Bug fix |
| 3d. Date bounds | ~15 min | Bug fix |
| 3e. updateLinks | ~5 min | Bug fix |
| 3f. Dedup | ~45 min | Code quality |
| 4. Delegation | ~20 min | Performance |
| 5a. Dark mode | ~30 min | UX |
| 5b. Parser feedback | ~15 min | UX |
| 6a. CSP | ~10 min | Security |
| 6b. Cargo cleanup | ~5 min | DX |
| 6c. ESLint | ~15 min | DX |
| **Total** | **~5.5 hours** | |

---

## What NOT to Change

- **No framework migration.** Vanilla JS is the right call for this app's complexity.
- **No bundler.** The app is 3 files served directly. Adding Vite/Webpack would increase complexity for zero benefit at this scale.
- **No TypeScript.** Would require a build step and bundler. Not worth it for <700 lines.
- **No backend data migration to SQLite/filesystem.** localStorage is fine for this use case. The app is single-user, single-window.
- **Don't restructure into modules with ES imports.** Without a bundler, this means either `<script type="module">` (works but adds complexity) or multiple `<script>` tags (ordering issues). Keep as one file but organize with clear section headers.
