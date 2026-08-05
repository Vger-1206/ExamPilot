const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');

// 用括号匹配提取指定函数体的源码字符串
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

global.document = {
  createElement: function() {
    const el = { _text: '', innerHTML: '' };
    Object.defineProperty(el, 'textContent', {
      get: function() { return this._text; },
      set: function(v) {
        this._text = String(v);
        this.innerHTML = this._text
          .replace(/&/g, '&amp;').replace(/</g, '&lt;')
          .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      }
    });
    return el;
  }
};
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

const makeFn = (name) => eval('(' + extract(name).replace('function ' + name, 'function') + ')');
const safeTruncate = makeFn('safeTruncate');
const renderMarkdown = makeFn('renderMarkdown');

const cases = [
  { name: '纯文本+换行', input: '第一行\n第二行', expect: '第一行<br>第二行' },
  { name: '粗体', input: '这是**重点**内容', expectContains: '<strong>重点</strong>' },
  { name: '斜体', input: '这是*重点*内容', expectContains: '<em>重点</em>' },
  { name: '粗斜体混合', input: '**粗**和*斜*', expectContains: '<strong>粗</strong>' },
  { name: '列表', input: '- 第一项\n- 第二项', expectContains: '<ul><li>第一项</li><li>第二项</li></ul>' },
  { name: '列表+粗体', input: '- **重点**项', expectContains: '<li><strong>重点</strong>项</li>' },
  { name: '行内代码', input: '用 `a*b` 表示', expectContains: '<code>a*b</code>' },
  { name: '代码内星号不被斜体化', input: '`3*4` 结果', expectContains: '<code>3*4</code>' },
  { name: 'XSS 防护', input: '<img src=x onerror=alert(1)>', expectNotContains: '<img' },
  { name: '普通乘法不误判斜体', input: '2*3 乘法', expectNotContains: '<em>' },
  { name: '空输入', input: '', expectContains: '暂无笔记' },
];

let pass = 0, fail = 0;
for (const c of cases) {
  const out = renderMarkdown(c.input);
  let ok = true;
  if (c.expect !== undefined) ok = out.includes(c.expect);
  if (c.expectContains) ok = ok && out.includes(c.expectContains);
  if (c.expectNotContains) ok = ok && !out.includes(c.expectNotContains);
  if (ok) { pass++; console.log('OK  ' + c.name); }
  else { fail++; console.log('FAIL ' + c.name + '\n     输入: ' + JSON.stringify(c.input) + '\n     输出: ' + out); }
}

// safeTruncate 代理对测试
const emoji = '\u{1F4DA}'.repeat(30) + 'X';
const t1 = safeTruncate(emoji, 50);
if (/[\uD800-\uDBFF]$/.test(t1)) { fail++; console.log('FAIL safeTruncate 切坏代理对'); }
else { pass++; console.log('OK  safeTruncate 不切坏代理对'); }

const cn = '中文'.repeat(40);
const t2 = safeTruncate(cn, 50);
if (!t2.includes('…')) { fail++; console.log('FAIL safeTruncate 未加省略号'); }
else { pass++; console.log('OK  safeTruncate 超长加省略号'); }

console.log('\n结果: ' + pass + '/' + (pass + fail) + ' 通过');
process.exit(fail > 0 ? 1 : 0);
