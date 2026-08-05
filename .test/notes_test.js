// 验证 saveTaskNote/toggleTaskNote 的核心逻辑：数据同步、保存后预览更新
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');

function extract(fnName) {
  const idx = src.indexOf('function ' + fnName + '(');
  if (idx < 0) throw new Error('未找到 ' + fnName);
  const start = src.indexOf('{', idx);
  let depth = 1, i = start + 1;
  while (depth > 0 && i < src.length) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') depth--;
    i++;
  }
  return src.slice(idx, i);
}

// ===== 最小 DOM 桩 =====
function makeEl(tag) {
  const el = {
    tagName: tag,
    children: [],
    classList: { _s: new Set(), contains(c) { return this._s.has(c); }, toggle(c, f) { if (f === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else { f ? this._s.add(c) : this._s.delete(c); } }, add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); } },
    dataset: {},
    style: {},
    _value: '',
    get value() { return this._value; },
    set value(v) { this._value = v; },
    _text: '',
    get textContent() { return this._text; },
    set textContent(v) {
      this._text = String(v);
      this.innerHTML = this._text
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    },
    focus() {},
    querySelector(sel) {
      if (sel === 'textarea') return this._textarea || (this._textarea = makeEl('textarea'));
      if (sel === '.task-note-preview') return this._preview || (this._preview = makeEl('div'));
      if (sel === '.task-notes-preview') return this._notesPreview || (this._notesPreview = makeEl('div'));
      return null;
    },
    closest(sel) {
      // 模拟 .closest('.task-item')
      if (sel === '.task-item') return this._taskItem || (this._taskItem = makeEl('div'));
      return null;
    }
  };
  return el;
}

// 全局依赖
const toastMsgs = [];
global.showToast = function(m, t) { toastMsgs.push({ m, t }); };

// 提取并加载 renderMarkdown（复用）
function makeFn(name) { return eval('(' + extract(name).replace('function ' + name, 'function') + ')'); }
global.document = { createElement: makeEl };
global.escapeHtml = makeFn('escapeHtml');
const renderMarkdown = makeFn('renderMarkdown');
const safeTruncate = makeFn('safeTruncate');

// 模拟状态
let tasksData = {
  '2026-08-05': [
    { id: 'task1', notes: '旧笔记', module: '言语理解', task: '听课' }
  ]
};
let currentDate = new Date(2026, 7, 5); // 2026-08-05
function formatDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + dd;
}
let savedCalls = 0;
global.saveTasks = function() { savedCalls++; };

// ===== 加载被测函数 =====
const allEls = {};
global.document.getElementById = function(id) { return allEls[id] || null; };
// closeTaskNote 依赖 document.getElementById
const closeTaskNote = new Function('document',
  extract('closeTaskNote').replace('function closeTaskNote', 'function closeTaskNote') + ' return closeTaskNote;'
)(global.document);

// toggleTaskNote / saveTaskNote 通过 eval 在闭包中定义，注入所需的自由变量
const toggleTaskNote = eval(
  '(function(){\n' +
  '  var tasksData = arguments[0];\n' +
  '  var currentDate = arguments[1];\n' +
  '  var document = arguments[2];\n' +
  '  var formatDate = arguments[3];\n' +
  '  var renderMarkdown = arguments[4];\n' +
  '  ' + extract('toggleTaskNote').replace('function toggleTaskNote', 'function toggleTaskNote') + '\n' +
  '  return toggleTaskNote;\n' +
  '})')(tasksData, currentDate, global.document, formatDate, renderMarkdown)
;

const saveTaskNote = eval(
  '(function(){\n' +
  '  var tasksData = arguments[0];\n' +
  '  var currentDate = arguments[1];\n' +
  '  var document = arguments[2];\n' +
  '  var formatDate = arguments[3];\n' +
  '  var renderMarkdown = arguments[4];\n' +
  '  var showToast = arguments[5];\n' +
  '  var saveTasks = arguments[6];\n' +
  '  var closeTaskNote = arguments[7];\n' +
  '  ' + extract('saveTaskNote').replace('function saveTaskNote', 'function saveTaskNote') + '\n' +
  '  return saveTaskNote;\n' +
  '})')(tasksData, currentDate, global.document, formatDate, renderMarkdown, global.showToast, global.saveTasks, closeTaskNote)
;

// ===== 测试场景 =====
let pass = 0, fail = 0;
function check(name, cond) { if (cond) { pass++; console.log('OK  ' + name); } else { fail++; console.log('FAIL ' + name); } }

// 场景1：toggleTaskNote 打开时从数据源同步 textarea（模拟"保存后重开"场景）
// 先构造一个 editor 元素
const editor = makeEl('div');
const taskItem = makeEl('div');
const notesPreview = makeEl('div');
notesPreview.style = {};
notesPreview.textContent = '';
taskItem._notesPreview = notesPreview;
editor._taskItem = taskItem;
allEls['note-editor-task1'] = editor;

// 模拟：数据里 notes 已更新（比如被 saveTaskNote 改过），但 DOM 的 textarea 还是旧值
const ta = editor.querySelector('textarea');
ta.value = '旧缓存值';
tasksData['2026-08-05'][0].notes = '新笔记内容';

toggleTaskNote('task1');
check('打开时 textarea 同步为最新数据', ta.value === '新笔记内容');
check('打开时预览同步为最新数据', editor._preview.textContent === '新笔记内容' || editor._preview.innerHTML.includes('新笔记内容'));

// 场景2：saveTaskNote 保存后更新预览且不关闭编辑器
ta.value = '- 要点1\n- 要点2\n**加粗**';
saveTaskNote('task1');
check('数据已写入 tasksData', tasksData['2026-08-05'][0].notes === '- 要点1\n- 要点2\n**加粗**');
check('saveTasks 被调用', savedCalls >= 1);
check('预览已渲染 Markdown', editor._preview.innerHTML.includes('<li>要点1</li>') && editor._preview.innerHTML.includes('<strong>加粗</strong>'));
check('编辑器保持打开', editor.classList.contains('open'));
check('显示保存 toast', toastMsgs.some(t => t.m === '笔记已保存'));

// 场景3：任务已从数据中删除但编辑器仍打开时提示错误且不写入
const taskDeletedEditor = makeEl('div');
allEls['note-editor-deleted'] = taskDeletedEditor;
taskDeletedEditor.querySelector('textarea').value = '内容';
// 数据里没有 id 为 deleted 的任务
const savedBefore = savedCalls;
saveTaskNote('deleted');
check('数据缺失时不写入', savedCalls === savedBefore);
check('显示错误 toast', toastMsgs.some(t => t.m === '任务不存在或已变更'));

// 场景4：清空笔记后预览摘要隐藏
ta.value = '';
saveTaskNote('task1');
check('空笔记时数据为空字符串', tasksData['2026-08-05'][0].notes === '');
check('空笔记时预览摘要隐藏', notesPreview.style.display === 'none');

console.log('\n结果: ' + pass + '/' + (pass + fail) + ' 通过');
process.exit(fail > 0 ? 1 : 0);
