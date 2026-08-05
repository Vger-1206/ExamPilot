// ===== 工具函数 =====
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// 安全截断：按 Unicode 码点截断，避免切坏 emoji/代理对
function safeTruncate(str, max) {
  if (!str || str.length <= max) return str;
  var result = '', count = 0;
  for (var i = 0; i < str.length && count < max; i++) {
    var code = str.charCodeAt(i);
    result += str[i];
    if (code >= 0xD800 && code <= 0xDBFF && i + 1 < str.length) {
      result += str[++i]; // 代理对，两个码元算一个字符
    }
    count++;
  }
  return result + '…';
}

function isMobile() {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

function isTablet() {
  // 使用 screen width + UA 判断平板（iPad 或大屏 Android）
  return /iPad|Android(?!.*Mobile)|Tablet/i.test(navigator.userAgent)
    || (screen.width >= 600 && /Android/i.test(navigator.userAgent));
}

// 设备检测并添加 CSS 类
if (isMobile()) {
  document.documentElement.classList.add('is-mobile');
}
if (isTablet()) {
  document.documentElement.classList.add('is-tablet');
}

// 安全调用 Tauri 命令（移动端部分命令不可用）
function tauriInvoke(cmd, args) {
  if (!window.__TAURI_INTERNALS__) return Promise.resolve();
  return window.__TAURI_INTERNALS__.invoke(cmd, args).catch(function(err) {
    console.warn('Tauri command failed (expected on mobile):', cmd, err);
  });
}

// 在系统浏览器中打开外部链接（修复手机/平板点击链接无反应）
function openExternal(url) {
  if (!url) return;
  if (window.__TAURI_INTERNALS__) {
    window.__TAURI_INTERNALS__.invoke('plugin:shell|open', { path: url }).catch(function(err) {
      console.warn('shell open failed, fallback:', err);
      window.open(url, '_blank');
    });
  } else {
    window.open(url, '_blank');
  }
}

// 全局拦截 target=_blank 链接，通过系统浏览器打开
document.addEventListener('click', function(e) {
  var link = e.target.closest('a[target="_blank"]');
  if (link) {
    e.preventDefault();
    openExternal(link.href);
  }
}, false);

function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

function formatDateCN(date) {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  return m + '月' + d + '日 周' + weekdays[date.getDay()];
}

function generateId() {
  return 'custom_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
}

function makeDailyId(dateStr, module, index) {
  return 'daily_' + dateStr + '_' + module + '_' + index;
}

// ===== Toast =====
function showToast(message, type) {
  type = type || 'info';
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = 'toast ' + type;
  void toast.offsetWidth;
  toast.classList.add('show');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(function() { toast.classList.remove('show'); }, 2500);
}

// ===== 配置 =====
let settings = {
  autoStart: false,
  alwaysOnTop: true,
  startDate: formatDate(new Date()),
  examDate: '',
  phase: 'basic',
  appName: '考公任务清单',
  peopleDailyUrl: 'https://paper.people.com.cn/rmrb/pc/layout/202607/20/node_01.html',
  banyuetanUrl: 'http://www.banyuetan.org/',
  xuexiUrl: 'https://www.xuexi.cn/',
  theme: 'default',
  themeColor: '#4361ee',
  reminders: []
};

// ===== 状态 =====
let currentDate = new Date();
let tasksData = {};
let editingTaskId = null;
let studyPlan = null; // null = 使用默认计划

// ===== 统计计算 =====
function calculateStats() {
  const dates = Object.keys(tasksData).sort();
  if (dates.length === 0) return null;

  let totalTasks = 0, completedTasks = 0;
  let streak = 0, maxStreak = 0;
  let currentStreak = 0;
  const moduleStats = {};
  const recent7 = [];

  // 计算连续打卡天数（从最近一天往前推）
  const today = formatDate(new Date());
  let checkDate = new Date(today);
  while (true) {
    const ds = formatDate(checkDate);
    const tasks = tasksData[ds];
    if (!tasks || tasks.length === 0) break;
    const allDone = tasks.every(function(t) { return t.completed; });
    if (!allDone) break;
    currentStreak++;
    checkDate.setDate(checkDate.getDate() - 1);
  }

  // 统计所有数据
  for (let i = 0; i < dates.length; i++) {
    const d = dates[i];
    const tasks = tasksData[d];
    if (!tasks) continue;
    let dayCompleted = 0;
    for (let j = 0; j < tasks.length; j++) {
      totalTasks++;
      if (tasks[j].completed) {
        completedTasks++;
        dayCompleted++;
      }
      const mod = tasks[j].module || '自定义';
      if (!moduleStats[mod]) moduleStats[mod] = { total: 0, completed: 0 };
      moduleStats[mod].total++;
      if (tasks[j].completed) moduleStats[mod].completed++;
    }
    // 最近7天
    const today2 = new Date();
    const diff = Math.floor((today2.getTime() - new Date(d).getTime()) / (1000 * 60 * 60 * 24));
    if (diff >= 0 && diff < 7) {
      recent7.push({ date: d, total: tasks.length, completed: dayCompleted });
    }
  }

  return {
    totalTasks: totalTasks,
    completedTasks: completedTasks,
    completionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
    currentStreak: currentStreak,
    moduleStats: moduleStats,
    recent7: recent7,
    totalDays: dates.length
  };
}

function openStatsModal() {
  const stats = calculateStats();
  const overlay = document.getElementById('statsOverlay');
  const content = document.getElementById('statsContent');

  if (!stats) {
    content.innerHTML = '<div class="empty-state"><div class="empty-state-text">暂无学习数据</div></div>';
    overlay.classList.add('active');
    return;
  }

  let html = '';

  // 概览卡片
  html += '<div class="stats-cards">';
  html += '<div class="stats-card"><div class="stats-card-value">' + stats.currentStreak + '</div><div class="stats-card-label">连续打卡</div></div>';
  html += '<div class="stats-card"><div class="stats-card-value">' + stats.completionRate + '%</div><div class="stats-card-label">总完成率</div></div>';
  html += '<div class="stats-card"><div class="stats-card-value">' + stats.totalDays + '</div><div class="stats-card-label">学习天数</div></div>';
  html += '</div>';

  // 模块进度
  html += '<div class="stats-section-title">模块进度</div>';
  const modOrder = ['言语理解', '判断推理', '资料分析', '数量关系', '申论', '常识/时政', '复盘'];
  for (let i = 0; i < modOrder.length; i++) {
    const ms = stats.moduleStats[modOrder[i]];
    if (!ms) continue;
    const pct = ms.total > 0 ? Math.round((ms.completed / ms.total) * 100) : 0;
    html += '<div class="stats-module-row">';
    html += '<div class="stats-module-name">' + escapeHtml(modOrder[i]) + '</div>';
    html += '<div class="stats-module-bar"><div class="stats-module-fill" style="width:' + pct + '%"></div></div>';
    html += '<div class="stats-module-pct">' + pct + '%</div>';
    html += '</div>';
  }

  // 最近7天趋势
  if (stats.recent7.length > 0) {
    html += '<div class="stats-section-title">最近7天</div>';
    html += '<div class="stats-trend">';
    const sorted7 = stats.recent7.sort(function(a, b) { return a.date.localeCompare(b.date); });
    for (let i = 0; i < sorted7.length; i++) {
      const d = sorted7[i];
      const pct = d.total > 0 ? Math.round((d.completed / d.total) * 100) : 0;
      const dayLabel = d.date.slice(5); // MM-DD
      html += '<div class="stats-trend-col">';
      html += '<div class="stats-trend-bar-wrap"><div class="stats-trend-bar" style="height:' + pct + '%"></div></div>';
      html += '<div class="stats-trend-label">' + dayLabel + '</div>';
      html += '</div>';
    }
    html += '</div>';
  }

  // 专注时长统计
  html += '<div class="stats-section-title">专注时长</div>';
  html += '<div id="focusChartContainer"></div>';

  content.innerHTML = html;
  overlay.classList.add('active');

  // 渲染图表（DOM 刚插入，需要等一帧）
  setTimeout(function() {
    renderFocusCharts(document.getElementById('focusChartContainer'));
  }, 50);
}

function closeStatsModal() {
  document.getElementById('statsOverlay').classList.remove('active');
}
let timerState = { running: false, totalSeconds: 0, seconds: 0, taskName: '', intervalId: null, startedAt: null, mode: 'custom', phase: 'focus', sessionCount: 0 };

function parseDuration(str) {
  if (!str) return 0;
  const hMatch = str.match(/([\d.]+)\s*h/);
  const mMatch = str.match(/(\d+)\s*min/);
  let seconds = 0;
  if (hMatch) seconds += parseFloat(hMatch[1]) * 3600;
  if (mMatch) seconds += parseInt(mMatch[1]) * 60;
  if (!hMatch && !mMatch) {
    const numMatch = str.match(/([\d.]+)/);
    if (numMatch) seconds = parseFloat(numMatch[1]) * 60;
  }
  return Math.round(seconds);
}

function formatTimerDisplay(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

// 从任务名称推断所属模块
function inferModule(taskName) {
  var knownModules = ['言语理解','判断推理','资料分析','数量关系','申论','常识/时政','复盘'];
  for (var i = 0; i < knownModules.length; i++) {
    if (taskName.indexOf(knownModules[i]) >= 0) return knownModules[i];
  }
  return '专注';
}

// 点击任务时长触发计时（绝对时间模式，锁屏后继续）
function startTimer(taskName, durationStr) {
  if (timerState.intervalId) clearInterval(timerState.intervalId);
  var seconds = parseDuration(durationStr);
  if (seconds <= 0) { showToast('无法解析时长', 'error'); return; }
  startTimerDirect(taskName, seconds);
}

function startTimerDirect(taskName, totalSeconds) {
  if (timerState.intervalId) clearInterval(timerState.intervalId);
  timerState = {
    running: true,
    totalSeconds: totalSeconds,
    seconds: totalSeconds,
    taskName: taskName,
    startedAt: Date.now(),
    intervalId: null,
    mode: 'custom',
    phase: 'focus',
    sessionCount: timerState.sessionCount || 0
  };
  document.getElementById('timerBar').style.display = '';
  document.getElementById('timerTaskName').textContent = taskName;
  document.getElementById('timerDisplay').textContent = formatTimerDisplay(totalSeconds);
  document.getElementById('timerPause').textContent = '⏸';
  // 请求通知权限
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
  timerState.intervalId = setInterval(timerTick, 1000);
}

function timerTick() {
  if (!timerState.running) return;
  // 用绝对时间差计算剩余时间——锁屏/后台后回来仍然准确
  var elapsed = Math.floor((Date.now() - timerState.startedAt) / 1000);
  var remaining = timerState.totalSeconds - elapsed;
  if (remaining < 0) remaining = 0;
  timerState.seconds = remaining;
  document.getElementById('timerDisplay').textContent = formatTimerDisplay(remaining);
  if (remaining <= 0) {
    clearInterval(timerState.intervalId);
    timerState.intervalId = null;
    timerState.running = false;
    onTimerComplete();
  }
}

function onTimerComplete() {
  var taskName = timerState.taskName || '任务';
  // 音效
  try {
    var ctx = new (window.AudioContext || window.webkitAudioContext)();
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.value = 800; gain.gain.value = 0.3;
    osc.start(); setTimeout(function() { osc.stop(); ctx.close(); }, 500);
  } catch (e) {}
  // 系统通知
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification('计时结束 - 考公任务清单', { body: taskName + ' 已完成！' }); } catch(e) {}
  }
  // 记录专注日志
  logFocusSession(taskName, timerState.totalSeconds || 0);
  // 番茄钟循环
  if (timerState.mode === 'pomodoro') {
    var sessionCount = (timerState.sessionCount || 0) + 1;
    timerState.sessionCount = sessionCount;
    var breakMin = parseInt(document.getElementById('pomodoroBreak').value) || 5;
    document.getElementById('pomodoroCount').textContent = sessionCount;
    if (confirm('🍅 番茄 ' + sessionCount + ' 完成！休息 ' + breakMin + ' 分钟？')) {
      startTimerDirect('☕ 休息 (' + breakMin + 'min)', breakMin * 60);
      timerState.mode = 'pomodoro';
      timerState.phase = 'break';
      return;
    }
  }
  showToast('计时结束！', 'success');
}

function toggleTimerPause() {
  if (timerState.seconds <= 0 && !timerState.running) return;
  timerState.running = !timerState.running;
  document.getElementById('timerPause').textContent = timerState.running ? '⏸' : '▶';
}

function stopTimer() {
  if (timerState.intervalId) clearInterval(timerState.intervalId);
  timerState = { running: false, seconds: 0, taskName: '', intervalId: null };
  document.getElementById('timerBar').style.display = 'none';
  document.documentElement.classList.remove('focus-mode');
}

// 专注全屏模式
function toggleFocusMode() {
  document.documentElement.classList.toggle('focus-mode');
}

// ===== 计时器弹窗 =====
function openTimerModal() {
  document.getElementById('timerModalOverlay').classList.add('active');
  document.getElementById('timerModalTitle').textContent = '⏱ 计时器';
  // 默认选中自定义标签
  document.querySelectorAll('#timerTabs .tab').forEach(function(t) { t.classList.remove('active'); });
  document.querySelector('#timerTabs .tab[data-tab="custom"]').classList.add('active');
  document.getElementById('timerTabCustom').style.display = '';
  document.getElementById('timerTabPomodoro').style.display = 'none';
}
function closeTimerModal() {
  document.getElementById('timerModalOverlay').classList.remove('active');
}
function startCustomTimer() {
  var h = parseInt(document.getElementById('timerHours').value) || 0;
  var m = parseInt(document.getElementById('timerMinutes').value) || 0;
  var s = parseInt(document.getElementById('timerSeconds').value) || 0;
  var total = h * 3600 + m * 60 + s;
  if (total <= 0) { showToast('请设置计时时长', 'error'); return; }
  var taskName = document.getElementById('timerCustomTask').value.trim() || '自定义计时';
  startTimerDirect(taskName, total);
  closeTimerModal();
}
function startPomodoro() {
  var focusMin = parseInt(document.getElementById('pomodoroFocus').value) || 25;
  var breakMin = parseInt(document.getElementById('pomodoroBreak').value) || 5;
  startTimerDirect('🍅 专注 (' + focusMin + 'min)', focusMin * 60);
  timerState.mode = 'pomodoro';
  timerState.phase = 'focus';
  closeTimerModal();
}

// ===== 专注日志（学习时长统计） =====
function loadFocusLog() { try { var s = localStorage.getItem('exam_planner_focus_log'); if (s) return JSON.parse(s); } catch(e) {} return []; }
function saveFocusLog(log) { localStorage.setItem('exam_planner_focus_log', JSON.stringify(log)); }
function logFocusSession(taskName, seconds) {
  var log = loadFocusLog();
  var today = formatDate(new Date());
  var module = '专注';
  // 从任务名推断模块
  var knownModules = ['言语理解','判断推理','资料分析','数量关系','申论','常识/时政','复盘'];
  for (var i = 0; i < knownModules.length; i++) {
    if (taskName.indexOf(knownModules[i]) >= 0) { module = knownModules[i]; break; }
  }
  log.push({ date: today, taskName: taskName, seconds: seconds, module: module, ts: Date.now() });
  saveFocusLog(log);
}

// ===== 学习时长统计图表 =====
function renderFocusCharts(container) {
  var log = loadFocusLog();
  var today = formatDate(new Date());
  // 今日统计
  var todaySeconds = 0;
  var weekSeconds = 0;
  var weekData = {};
  var moduleData = {};
  var now = new Date();
  for (var i = 0; i < log.length; i++) {
    var entry = log[i];
    if (entry.date === today) todaySeconds += entry.seconds;
    var diff = Math.floor((now.getTime() - new Date(entry.date).getTime()) / (1000 * 60 * 60 * 24));
    if (diff >= 0 && diff < 7) {
      weekSeconds += entry.seconds;
      weekData[entry.date] = (weekData[entry.date] || 0) + entry.seconds;
      moduleData[entry.module] = (moduleData[entry.module] || 0) + entry.seconds;
    }
  }
  var html = '';
  // 摘要
  html += '<div class="stats-summary-row">';
  html += '<div class="stats-summary-item"><div class="stats-card-value">' + Math.round(todaySeconds / 60) + '</div><div class="stats-card-label">今日专注(分钟)</div></div>';
  html += '<div class="stats-summary-item"><div class="stats-card-value">' + Math.round(weekSeconds / 60) + '</div><div class="stats-card-label">本周专注(分钟)</div></div>';
  html += '<div class="stats-summary-item"><div class="stats-card-value">' + Object.keys(weekData).length + '</div><div class="stats-card-label">学习天数</div></div>';
  html += '</div>';
  // 近7天柱状图
  html += '<div class="chart-title">近7天专注时长（分钟）</div>';
  html += '<div class="chart-container"><canvas id="weekChart" height="120"></canvas></div>';
  container.innerHTML = html;
  // 画柱状图
  var canvas = document.getElementById('weekChart');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var dpr = window.devicePixelRatio || 1;
  var rect = canvas.parentElement.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = 120 * dpr;
  canvas.style.width = rect.width + 'px';
  canvas.style.height = '120px';
  ctx.scale(dpr, dpr);
  var w = rect.width, h = 120;
  // 生成近7天日期
  var days = [];
  for (var i = 6; i >= 0; i--) {
    var d = new Date(now); d.setDate(d.getDate() - i);
    days.push(formatDate(d));
  }
  var maxVal = 1;
  var values = days.map(function(d) { var v = Math.round((weekData[d] || 0) / 60); if (v > maxVal) maxVal = v; return v; });
  if (maxVal < 10) maxVal = 10;
  var barW = (w - 20) / days.length - 6;
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'center';
  for (var i = 0; i < days.length; i++) {
    var x = 10 + i * ((w - 20) / days.length);
    var barH = (values[i] / maxVal) * (h - 30);
    ctx.fillStyle = '#4361ee';
    ctx.beginPath();
    ctx.roundRect(x, h - 20 - barH, barW, barH, 3);
    ctx.fill();
    ctx.fillStyle = '#6c757d';
    ctx.fillText(days[i].slice(5), x + barW / 2, h - 4);
    if (values[i] > 0) {
      ctx.fillStyle = '#1a1a2e';
      ctx.font = '9px sans-serif';
      ctx.fillText(values[i], x + barW / 2, h - 24 - barH);
      ctx.font = '10px sans-serif';
    }
  }
  // 模块分布
  html = '<div class="chart-title" style="margin-top:16px">本周各模块专注分布</div>';
  html += '<div class="chart-container"><canvas id="moduleChart" height="120"></canvas></div>';
  container.insertAdjacentHTML('beforeend', html);
  var canvas2 = document.getElementById('moduleChart');
  if (!canvas2) return;
  var ctx2 = canvas2.getContext('2d');
  var rect2 = canvas2.parentElement.getBoundingClientRect();
  canvas2.width = rect2.width * dpr;
  canvas2.height = 120 * dpr;
  canvas2.style.width = rect2.width + 'px';
  canvas2.style.height = '120px';
  ctx2.scale(dpr, dpr);
  var w2 = rect2.width, h2 = 120;
  var modules = Object.keys(moduleData).sort();
  var totalMin = modules.reduce(function(sum, m) { return sum + Math.round(moduleData[m] / 60); }, 0);
  if (totalMin === 0) totalMin = 1;
  var colors = ['#4361ee','#2ec4b6','#e63946','#f4a261','#264653','#e9c46a','#a855f7'];
  var x = 10;
  ctx2.font = '10px sans-serif';
  ctx2.textAlign = 'center';
  for (var i = 0; i < modules.length; i++) {
    var pct = Math.round(moduleData[modules[i]] / 60 / totalMin * 100);
    var segW = Math.max(20, (w2 - 20) * (moduleData[modules[i]] / 60 / totalMin));
    if (i === modules.length - 1) segW = w2 - 20 - x + 10;
    ctx2.fillStyle = colors[i % colors.length];
    ctx2.beginPath();
    ctx2.roundRect(x, 10, segW, 16, 3);
    ctx2.fill();
    ctx2.fillStyle = '#fff';
    ctx2.font = '9px sans-serif';
    if (segW > 30) ctx2.fillText(Math.round(moduleData[modules[i]] / 60) + 'min', x + segW / 2, 22);
    ctx2.fillStyle = '#6c757d';
    ctx2.font = '10px sans-serif';
    ctx2.fillText(modules[i].substring(0, 4), x + segW / 2, 44);
    ctx2.font = '9px sans-serif';
    x += segW + 2;
  }
}

// ===== 任务拖拽排序（优化版） =====
function setupDragDrop() {
  var list = document.getElementById('taskList');
  if (!list) return;

  var draggedItem = null;
  var ghost = null;
  var dropLine = null;
  var dragData = { startY: 0, startX: 0, moved: false };

  function createDropLine() {
    var line = document.createElement('div');
    line.className = 'drag-drop-line';
    return line;
  }

  function onDragStart(e, isTouch) {
    var handle = e.target.closest('.drag-handle');
    if (!handle) return;
    var item = e.target.closest('.task-item');
    if (!item) return;
    e.preventDefault();
    draggedItem = item;
    var rect = item.getBoundingClientRect();
    dragData.startY = isTouch ? e.touches[0].clientY : e.clientY;
    dragData.startX = isTouch ? e.touches[0].clientX : e.clientX;
    dragData.moved = false;

    // Ghost element
    ghost = item.cloneNode(true);
    ghost.className = item.className + ' drag-ghost';
    ghost.style.position = 'fixed';
    ghost.style.width = rect.width + 'px';
    ghost.style.top = rect.top + 'px';
    ghost.style.left = rect.left + 'px';
    ghost.style.pointerEvents = 'none';
    ghost.style.zIndex = '9999';
    ghost.style.opacity = '0.85';
    ghost.style.transform = 'scale(1.02) rotate(1deg)';
    ghost.style.boxShadow = '0 8px 24px rgba(0,0,0,0.15)';
    ghost.style.transition = 'none';
    document.body.appendChild(ghost);

    // Original becomes transparent
    item.style.opacity = '0.2';
    item.style.transition = 'opacity 0.15s';

    // Drop line
    dropLine = createDropLine();
    item.parentNode.insertBefore(dropLine, item);

    // Mark as dragging
    item.classList.add('is-dragging');
  }

  function onDragMove(e, isTouch) {
    if (!draggedItem || !ghost) return;
    e.preventDefault();
    var cx = isTouch ? e.touches[0].clientX : e.clientX;
    var cy = isTouch ? e.touches[0].clientY : e.clientY;
    dragData.moved = true;

    // Move ghost
    ghost.style.top = (cy - 20) + 'px';
    ghost.style.left = (cx - 40) + 'px';

    // Find drop position
    var allItems = draggedItem.parentNode.querySelectorAll('.task-item');
    var closestItem = null;
    var closestDist = Infinity;
    var insertBefore = true;

    allItems.forEach(function(item) {
      if (item === draggedItem) return;
      var r = item.getBoundingClientRect();
      var midY = r.top + r.height / 2;
      var dist = Math.abs(cy - midY);
      if (dist < closestDist) {
        closestDist = dist;
        closestItem = item;
        insertBefore = cy < midY;
      }
    });

    // Move drop line
    if (closestItem && dropLine) {
      if (insertBefore) {
        closestItem.parentNode.insertBefore(dropLine, closestItem);
      } else {
        closestItem.parentNode.insertBefore(dropLine, closestItem.nextSibling);
      }
    }
    // Scroll container if near edge
    var listRect = list.getBoundingClientRect();
    var scrollThreshold = 30;
    if (cy - listRect.top < scrollThreshold) {
      list.scrollTop -= 5;
    } else if (listRect.bottom - cy < scrollThreshold) {
      list.scrollTop += 5;
    }
  }

  function onDragEnd() {
    if (!draggedItem) return;
    // Remove ghost
    if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
    ghost = null;

    // Move dragged item to drop line position
    if (dropLine && dropLine.parentNode) {
      if (dragData.moved) {
        dropLine.parentNode.insertBefore(draggedItem, dropLine);
        // Update data
        saveTaskOrder();
        // Re-render to refresh visual state
        render();
      }
      dropLine.parentNode.removeChild(dropLine);
    }
    dropLine = null;

    // Restore original
    draggedItem.style.opacity = '';
    draggedItem.style.transition = '';
    draggedItem.classList.remove('is-dragging');
    draggedItem = null;
    dragData.moved = false;
  }

  // === Touch support ===
  list.addEventListener('touchstart', function(e) {
    if (e.target.closest('.drag-handle')) {
      onDragStart(e, true);
    }
  }, { passive: false });

  document.addEventListener('touchmove', function(e) {
    if (draggedItem) onDragMove(e, true);
  }, { passive: false });

  document.addEventListener('touchend', function(e) {
    if (draggedItem) onDragEnd();
  });

  // === Mouse support ===
  list.addEventListener('mousedown', function(e) {
    if (e.target.closest('.drag-handle')) {
      onDragStart(e, false);
    }
  });

  document.addEventListener('mousemove', function(e) {
    if (draggedItem) onDragMove(e, false);
  });

  document.addEventListener('mouseup', function() {
    if (draggedItem) onDragEnd();
  });
}

function saveTaskOrder() {
  var list = document.getElementById('taskList');
  var items = list.querySelectorAll('.task-item');
  var dateStr = formatDate(currentDate);
  var tasks = tasksData[dateStr];
  if (!tasks) return;
  var ordered = [];
  items.forEach(function(item) {
    var id = item.dataset.id;
    for (var i = 0; i < tasks.length; i++) {
      if (tasks[i].id === id) { ordered.push(tasks[i]); break; }
    }
  });
  // Add any tasks not found in DOM
  tasks.forEach(function(t) {
    if (ordered.indexOf(t) < 0) ordered.push(t);
  });
  tasksData[dateStr] = ordered;
  saveTasks();
}

// ===== Markdown 任务笔记 =====
function toggleTaskNote(id) {
  var editor = document.getElementById('note-editor-' + id);
  if (!editor) return;
  var willOpen = !editor.classList.contains('open');
  editor.classList.toggle('open');
  if (willOpen) {
    // 从数据源重新同步内容，避免显示渲染时的旧缓存
    var tasks = tasksData[formatDate(currentDate)];
    if (tasks) {
      for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id === id) {
          editor.querySelector('textarea').value = tasks[i].notes || '';
          var preview = editor.querySelector('.task-note-preview');
          if (preview) preview.innerHTML = renderMarkdown(tasks[i].notes || '');
          break;
        }
      }
    }
    editor.querySelector('textarea').focus();
  }
}
function closeTaskNote(id) {
  var editor = document.getElementById('note-editor-' + id);
  if (editor) editor.classList.remove('open');
}
function saveTaskNote(id) {
  var editor = document.getElementById('note-editor-' + id);
  if (!editor) return;
  var textarea = editor.querySelector('textarea');
  var tasks = tasksData[formatDate(currentDate)];
  if (!tasks) return;
  var found = false;
  for (var i = 0; i < tasks.length; i++) {
    if (tasks[i].id === id) {
      tasks[i].notes = textarea.value;
      found = true;
      break;
    }
  }
  if (!found) { showToast('任务不存在或已变更', 'error'); return; }
  saveTasks();
  showToast('笔记已保存', 'success');
  // 保存后同步预览，编辑器保持打开可继续编辑
  var preview = editor.querySelector('.task-note-preview');
  if (preview) preview.innerHTML = renderMarkdown(textarea.value);
  // 同步列表里的预览摘要（若笔记变空则隐藏）
  var notesPreview = editor.closest('.task-item').querySelector('.task-notes-preview');
  if (notesPreview) {
    if (textarea.value) {
      notesPreview.textContent = textarea.value.length > 50 ? textarea.value.slice(0, 50) + '…' : textarea.value;
      notesPreview.style.display = '';
    } else {
      notesPreview.style.display = 'none';
    }
  }
}
function renderMarkdown(text) {
  if (!text) return '<span style="color:var(--text-muted)">暂无笔记</span>';
  var html = escapeHtml(text);

  // 1) 行内代码最先处理：先占位，避免代码内的 * _ 被后面的粗体/斜体误伤
  var codePlaceholders = [];
  html = html.replace(/`([^`]+)`/g, function(m, code) {
    codePlaceholders.push(code);
    return '\u0000' + (codePlaceholders.length - 1) + '\u0000';
  });

  // 2) 无序列表（必须是整行匹配，- 或 * 开头加空格）
  html = html.replace(/^[\s]*[-*][\s]+(.+)$/gm, '<li>$1</li>');

  // 3) 粗体（优先于斜体，非贪婪、内容不含 *）
  html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');

  // 4) 斜体（避免吃掉列表记号、避免和粗体粘连，前后不能紧邻 *）
  html = html.replace(/(^|[^*\s])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

  // 5) 连续 <li> 合并成 <ul>（允许中间带空行，但 <ul> 只包裹 <li>）
  html = html.replace(/((?:<li>.*<\/li>(?:\n|<br>)*)+)/g, function(m) {
    return '<ul>' + m.replace(/<br\s*\/?>/g, '') + '</ul>';
  });

  // 6) 还原行内代码占位符
  html = html.replace(/\u0000(\d+)\u0000/g, function(m, idx) {
    return '<code>' + codePlaceholders[parseInt(idx, 10)] + '</code>';
  });

  // 7) 剩余换行转 <br>，再清除 <ul> 内误入的 <br>
  html = html.replace(/\n/g, '<br>');
  html = html.replace(/<ul>[\s\S]*?<\/ul>/g, function(m) { return m.replace(/<br\s*\/?>/g, ''); });
  return html;
}
// 在渲染任务列表时添加拖拽把手和笔记按钮
// 此功能集成在 render() 函数中

// ===== 学习计划持久化 =====
function loadPlan() { try { const s = localStorage.getItem('exam_planner_plan'); if (s) studyPlan = JSON.parse(s); } catch (e) { studyPlan = null; showToast('学习计划数据加载失败', 'error'); } }
function savePlan() { if (studyPlan) localStorage.setItem('exam_planner_plan', JSON.stringify(studyPlan)); else localStorage.removeItem('exam_planner_plan'); }

// ===== 解析学习计划 =====
function parsePlan(text) {
  const lines = text.split('\n');
  const phases = [];
  let currentPhase = null;
  let currentSection = ''; // '行测' or '申论'

  const monthMap = {'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10,'十一':11,'十二':12};

  function parseMonth(s) {
    s = s.trim();
    if (monthMap[s]) return monthMap[s];
    const m = s.match(/(\d{1,2})/);
    return m ? parseInt(m[1]) : 0;
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // 检测阶段头：XX阶段（M月—N月）
    const phaseMatch = line.match(/(.{2,6}阶段)[（(]?\s*(\S+?)[—\-~～至]\s*(\S+?)[）)]?/);
    if (phaseMatch) {
      currentPhase = {
        name: phaseMatch[1],
        startMonth: parseMonth(phaseMatch[2]),
        endMonth: parseMonth(phaseMatch[3]),
        modules: {}
      };
      phases.push(currentPhase);
      currentSection = '';
      continue;
    }

    if (!currentPhase) continue;

    // 检测小节标题
    if (/^行测[：:]/.test(line) || line === '行测') { currentSection = '行测'; continue; }
    if (/^申论[：:]/.test(line) || line === '申论') { currentSection = '申论'; continue; }

    // 解析模块行：模块名：描述
    const moduleMatch = line.match(/^(言语理解|判断推理|资料分析|数量关系|资料)[：:](.+)/);
    if (moduleMatch) {
      let moduleName = moduleMatch[1];
      if (moduleName === '资料') moduleName = '资料分析';
      const desc = moduleMatch[2];

      const moduleConfig = { type: 'course', topics: [] };

      // 提取课程名
      const courseMatch = desc.match(/听(.+?)(?:系统课|精讲|基础课|3\+2|课)/);
      if (courseMatch) moduleConfig.courseName = courseMatch[1];
      else {
        const altMatch = desc.match(/听(\S+?)(?:[（(]|，|,|约|每天|$)/);
        if (altMatch) moduleConfig.courseName = altMatch[1];
      }

      // 提取天数
      const daysMatch = desc.match(/(?:约)?(\d+)天/);
      if (daysMatch) moduleConfig.courseDays = parseInt(daysMatch[1]);

      // 提取每天刷题数
      const countMatch = desc.match(/每天刷(\d+)题/);
      if (countMatch) moduleConfig.dailyCount = parseInt(countMatch[1]);

      // 提取开始天数偏移
      const startDayMatch = desc.match(/第(\d+)天开始/);
      if (startDayMatch) moduleConfig.startDay = parseInt(startDayMatch[1]);

      currentPhase.modules[moduleName] = moduleConfig;
      continue;
    }

    // 申论模块（不在 moduleMatch 里，因为格式不同）
    if (currentSection === '申论' || (currentPhase && !currentPhase.modules['申论'] && /申论/.test(line))) {
      if (!currentPhase.modules['申论']) {
        currentPhase.modules['申论'] = { type: 'course', courseName: '申论系统课', courseDays: 6 };
      }
      const essayDaysMatch = line.match(/(?:约)?(\d+)天/);
      if (essayDaysMatch) currentPhase.modules['申论'].courseDays = parseInt(essayDaysMatch[1]);
      continue;
    }

    // 冲刺阶段的行测/申论整体描述
    if (currentPhase.name && currentPhase.name.indexOf('冲刺') >= 0) {
      if (/行测/.test(line)) {
        const sprintMockMatch = line.match(/每周至少(\d+)套/);
        currentPhase.modules['行测'] = { type: 'mock', weeklyTests: sprintMockMatch ? parseInt(sprintMockMatch[1]) : 3 };
      }
      if (/申论/.test(line) && !currentPhase.modules['申论']) {
        currentPhase.modules['申论'] = { type: 'mock', weeklyTests: 2 };
      }
    }
  }

  // 公共模块（每个阶段都有）
  for (let p = 0; p < phases.length; p++) {
    if (!phases[p].modules['常识/时政']) {
      phases[p].modules['常识/时政'] = { type: 'daily' };
    }
  }

  return { phases: phases };
}

// ===== 根据日期获取当前阶段 =====
function getCurrentPhase(date) {
  if (!studyPlan || !studyPlan.phases || studyPlan.phases.length === 0) return null;
  const month = date.getMonth() + 1;
  for (let i = 0; i < studyPlan.phases.length; i++) {
    const p = studyPlan.phases[i];
    if (month >= p.startMonth && month <= p.endMonth) return p;
  }
  // 如果不在任何阶段范围内，返回第一个或最后一个
  if (month < studyPlan.phases[0].startMonth) return studyPlan.phases[0];
  return studyPlan.phases[studyPlan.phases.length - 1];
}

// ===== 获取阶段内第几天 =====
function getDayInPhase(date, phase) {
  const startDate = new Date(settings.startDate);
  const phaseStart = new Date(date.getFullYear(), phase.startMonth - 1, 1);
  const effectiveStart = startDate > phaseStart ? startDate : phaseStart;
  const diff = date.getTime() - effectiveStart.getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24)) + 1;
}

// ===== 更新链接 =====
function updateLinks() {
  const y = currentDate.getFullYear();
  const m = String(currentDate.getMonth() + 1).padStart(2, '0');
  const d = String(currentDate.getDate()).padStart(2, '0');
  const ym = String(y) + m;

  const todayUrl = 'https://paper.people.com.cn/rmrb/pc/layout/' + ym + '/' + d + '/node_01.html';

  const btnOnline = document.getElementById('btnOnlineView');
  const btnPeopleDaily = document.getElementById('btnPeopleDaily');
  if (btnOnline) btnOnline.href = todayUrl;
  if (btnPeopleDaily) btnPeopleDaily.href = todayUrl;

  // 设置页面测试链接
  const testOnline = document.getElementById('testPeopleDailyUrl');
  const testBanyuetan = document.getElementById('testBanyuetanUrl');
  const testXuexi = document.getElementById('testXuexiUrl');
  if (testOnline) testOnline.href = todayUrl;
  if (testBanyuetan) testBanyuetan.href = settings.banyuetanUrl;
  if (testXuexi) testXuexi.href = settings.xuexiUrl;
}

// ===== 天数计算 =====
function getDaysSinceStart(date) {
  const startDate = new Date(settings.startDate);
  const diff = date.getTime() - startDate.getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24)) + 1;
}

// ===== 生成每日任务 =====
function generateDailyTasks(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return [];
  const date = new Date(dateStr);
  const dayNum = getDaysSinceStart(date);
  if (dayNum < 1) return [];

  // 如果有导入的计划，使用计划生成
  const phase = getCurrentPhase(date);
  if (phase) {
    return generateTasksFromPlan(dateStr, date, dayNum, date.getDay(), phase);
  }

  // 默认计划
  return generateDefaultTasks(dateStr, date, dayNum, date.getDay());
}

// ===== 从导入计划生成任务 =====
function generateTasksFromPlan(dateStr, date, dayNum, weekday, phase) {
  const tasks = [];
  let idx = 0;
  const dayInPhase = getDayInPhase(date, phase);
  const modules = phase.modules;

  // 常识/时政（每天都做）
  if (modules['常识/时政']) {
    tasks.push({ id: makeDailyId(dateStr, '常识时政', idx++), module: '常识/时政', task: '晨读：人民日报评论 + 成语积累', detail: '精读1-2篇人民日报评论员文章，摘抄3-5个高频成语', duration: '1h', completed: false, custom: false });
  }

  // 言语理解
  if (modules['言语理解']) {
    const cfg = modules['言语理解'];
    if (cfg.type === 'course' && cfg.courseDays && dayInPhase <= cfg.courseDays) {
      const topics = ['逻辑填空', '片段阅读', '语句排序', '语句衔接', '混搭填空', '言语综合'];
      const topicIdx = Math.min(dayInPhase - 1, topics.length - 1);
      const courseName = cfg.courseName || '精讲';
      tasks.push({ id: makeDailyId(dateStr, '言语理解', idx++), module: '言语理解', task: '听课：' + courseName + ' - ' + topics[topicIdx], detail: '听' + courseName + '第' + dayInPhase + '节；刷' + (cfg.dailyCount || 20) + '题', duration: '1.5h', completed: false, custom: false });
    } else {
      const count = cfg.dailyCount || 20;
      tasks.push({ id: makeDailyId(dateStr, '言语理解', idx++), module: '言语理解', task: '言语理解专项刷题 ' + count + '题', detail: '粉笔5000题/真题，限时' + Math.round(count * 0.75) + '分钟', duration: '30min', completed: false, custom: false });
    }
  }

  // 判断推理
  if (modules['判断推理']) {
    const cfg = modules['判断推理'];
    if (cfg.type === 'course' && cfg.courseDays && dayInPhase <= cfg.courseDays) {
      const courseName = cfg.courseName || '花生十三';
      const topics = ['逻辑判断', '定义判断', '类比推理', '排列组合', '加强削弱', '判断综合'];
      const topicIdx = Math.min(dayInPhase - 1, topics.length - 1);
      tasks.push({ id: makeDailyId(dateStr, '判断推理', idx++), module: '判断推理', task: '听课：' + courseName + ' - ' + topics[topicIdx], detail: '听' + courseName + '第' + dayInPhase + '节；刷' + (cfg.dailyCount || 30) + '题', duration: '1.5h', completed: false, custom: false });
    } else {
      const count = cfg.dailyCount || 30;
      tasks.push({ id: makeDailyId(dateStr, '判断推理', idx++), module: '判断推理', task: '判断推理专项刷题 ' + count + '题', detail: '混合题型，限时' + Math.round(count) + '分钟', duration: '40min', completed: false, custom: false });
    }
  }

  // 资料分析
  if (modules['资料分析']) {
    const cfg = modules['资料分析'];
    const startDay = cfg.startDay || 1;
    if (cfg.type === 'course' && cfg.courseDays && dayInPhase >= startDay && dayInPhase < startDay + cfg.courseDays) {
      const courseName = cfg.courseName || '高照3+2';
      const topics = ['增长率', '增长量', '比重', '倍数与比值', '平均数', '资料综合'];
      const topicIdx = Math.min(dayInPhase - startDay, topics.length - 1);
      tasks.push({ id: makeDailyId(dateStr, '资料分析', idx++), module: '资料分析', task: '听课：' + courseName + ' - ' + topics[topicIdx], detail: '听' + courseName + '第' + (topicIdx + 1) + '节；刷' + (cfg.dailyCount || 20) + '题', duration: '45min', completed: false, custom: false });
    } else if (dayInPhase >= startDay) {
      const count = cfg.dailyCount || 20;
      tasks.push({ id: makeDailyId(dateStr, '资料分析', idx++), module: '资料分析', task: '资料分析专项刷题 ' + count + '题', detail: '限时' + count + '分钟完成', duration: '30min', completed: false, custom: false });
    }
  }

  // 数量关系
  if (modules['数量关系']) {
    const cfg = modules['数量关系'];
    const startDay = cfg.startDay || 1;
    if (cfg.type === 'course' && cfg.courseDays && dayInPhase >= startDay && dayInPhase < startDay + cfg.courseDays) {
      const courseName = cfg.courseName || '高照基础课';
      const topics = ['工程问题', '行程问题', '经济利润', '数量综合'];
      const topicIdx = Math.min(dayInPhase - startDay, topics.length - 1);
      tasks.push({ id: makeDailyId(dateStr, '数量关系', idx++), module: '数量关系', task: '听课：' + courseName + ' - ' + topics[topicIdx], detail: '听' + courseName + '第' + (topicIdx + 1) + '节；刷' + (cfg.dailyCount || 10) + '题', duration: '1.25h', completed: false, custom: false });
    } else if (dayInPhase >= startDay) {
      const count = cfg.dailyCount || 10;
      tasks.push({ id: makeDailyId(dateStr, '数量关系', idx++), module: '数量关系', task: '数量关系专项刷题 ' + count + '题', detail: '优先做高频题型', duration: '20min', completed: false, custom: false });
    }
  }

  // 申论
  if (modules['申论']) {
    const cfg = modules['申论'];
    if (cfg.type === 'course' && cfg.courseDays && dayInPhase <= cfg.courseDays) {
      const topics = ['归纳概括', '提出对策', '综合分析', '贯彻执行', '公文写作', '大作文'];
      const topicIdx = Math.min(dayInPhase - 1, topics.length - 1);
      const courseName = cfg.courseName || '申论系统课';
      tasks.push({ id: makeDailyId(dateStr, '申论', idx++), module: '申论', task: '听课：' + courseName + ' - ' + topics[topicIdx], detail: '听' + courseName + '第' + (topicIdx + 1) + '节', duration: '1.5h', completed: false, custom: false });
    } else if (weekday === 3 || weekday === 6) {
      tasks.push({ id: makeDailyId(dateStr, '申论', idx++), module: '申论', task: '申论真题实战', detail: '选1套真题，限时150分钟', duration: '2.5h', completed: false, custom: false });
    } else {
      tasks.push({ id: makeDailyId(dateStr, '申论', idx++), module: '申论', task: '申论素材积累 + 范文精读', detail: '精读1-2篇范文', duration: '40min', completed: false, custom: false });
    }
  }

  // 冲刺阶段：行测模拟
  if (modules['行测'] && modules['行测'].type === 'mock') {
    if (weekday !== 0) {
      tasks.push({ id: makeDailyId(dateStr, '行测', idx++), module: '行测', task: '行测真题模拟', detail: '严格计时，完整一套行测真题', duration: '2h', completed: false, custom: false });
    }
  }

  // 复盘
  if (!modules['行测'] || modules['行测'].type !== 'mock') {
    tasks.push({ id: makeDailyId(dateStr, '复盘', idx++), module: '复盘', task: '错题复盘 + 整理笔记', detail: '回顾今天所有错题', duration: '1.5h', completed: false, custom: false });
  }

  // 常识/时政（每天第二条）
  if (modules['常识/时政']) {
    tasks.push({ id: makeDailyId(dateStr, '常识时政', idx++), module: '常识/时政', task: '李梦娇常识口诀 + 时政积累', detail: '背诵1-2个常识口诀模块', duration: '1h', completed: false, custom: false });
  }

  return tasks;
}

// ===== 默认任务生成 =====
function generateDefaultTasks(dateStr, date, dayNum, weekday) {
  const tasks = [];
  let idx = 0;

  tasks.push({ id: makeDailyId(dateStr, '常识时政', idx++), module: '常识/时政', task: '晨读：人民日报评论 + 成语积累', detail: '精读1-2篇人民日报评论员文章，摘抄3-5个高频成语', duration: '1h', completed: false, custom: false });

  const speechTopics = [
    { name: '逻辑填空', detail: '听郭熙精讲第1节；刷20题' },
    { name: '片段阅读', detail: '听郭熙精讲第2节；刷20题' },
    { name: '语句排序', detail: '听郭熙精讲第3节；刷15题' },
    { name: '语句衔接', detail: '听郭熙精讲第4节；刷15题' },
    { name: '混搭填空', detail: '听郭熙精讲第5节；刷20题' },
    { name: '言语综合', detail: '听郭熙精讲第6节；刷30题' }
  ];
  if (dayNum <= 6) { const t = speechTopics[dayNum - 1]; tasks.push({ id: makeDailyId(dateStr, '言语理解', idx++), module: '言语理解', task: '听课：郭熙精讲 - ' + t.name, detail: t.detail, duration: '1.5h', completed: false, custom: false }); }
  else { tasks.push({ id: makeDailyId(dateStr, '言语理解', idx++), module: '言语理解', task: '言语理解专项刷题 20题', detail: '粉笔5000题/真题，限时15分钟', duration: '30min', completed: false, custom: false }); }

  const judgeHT = [
    { name: '逻辑判断', detail: '听花生十三第1节；刷30题' },
    { name: '定义判断', detail: '听花生十三第2节；刷25题' },
    { name: '类比推理', detail: '听花生十三第3节；刷25题' },
    { name: '排列组合', detail: '听花生十三第4节；刷20题' },
    { name: '加强削弱', detail: '听花生十三第5节；刷30题' },
    { name: '判断综合', detail: '听花生十三第6节；刷35题' }
  ];
  const judgeLF = [
    { name: '图形推理基础', detail: '听龙飞图推第1节；刷20题' },
    { name: '图形推理进阶', detail: '听龙飞图推第2节；刷25题' },
    { name: '图形推理综合', detail: '听龙飞图推第3节；刷30题' }
  ];
  if (dayNum <= 6) { const jt = judgeHT[dayNum - 1]; tasks.push({ id: makeDailyId(dateStr, '判断推理', idx++), module: '判断推理', task: '听课：花生十三 - ' + jt.name, detail: jt.detail, duration: '1.5h', completed: false, custom: false }); }
  else if (dayNum <= 9) { const jf = judgeLF[dayNum - 7]; tasks.push({ id: makeDailyId(dateStr, '判断推理', idx++), module: '判断推理', task: '听课：龙飞图推 - ' + jf.name, detail: jf.detail, duration: '1.5h', completed: false, custom: false }); }
  else { tasks.push({ id: makeDailyId(dateStr, '判断推理', idx++), module: '判断推理', task: '判断推理专项刷题 30题', detail: '混合题型，限时30分钟', duration: '40min', completed: false, custom: false }); }

  const dataTopics = [
    { name: '增长率', detail: '听高照3+2第1节；刷15题' },
    { name: '增长量', detail: '听高照3+2第2节；刷15题' },
    { name: '比重', detail: '听高照3+2第3节；刷20题' },
    { name: '倍数与比值', detail: '听高照3+2第4节；刷15题' },
    { name: '平均数', detail: '听高照3+2第5节；刷15题' },
    { name: '资料综合', detail: '听高照3+2第6节；刷20题' }
  ];
  if (dayNum >= 4 && dayNum <= 15) { const di = Math.min(dayNum - 4, 5); const dt = dataTopics[di]; tasks.push({ id: makeDailyId(dateStr, '资料分析', idx++), module: '资料分析', task: '听课：高照3+2 - ' + dt.name, detail: dt.detail, duration: '45min', completed: false, custom: false }); }
  else if (dayNum > 15) { tasks.push({ id: makeDailyId(dateStr, '资料分析', idx++), module: '资料分析', task: '资料分析专项刷题 20题', detail: '限时20分钟完成', duration: '30min', completed: false, custom: false }); }

  const essayTopics = [
    { name: '归纳概括', detail: '听申论系统课第1节' },
    { name: '提出对策', detail: '听申论系统课第2节' },
    { name: '综合分析', detail: '听申论系统课第3节' },
    { name: '贯彻执行', detail: '听申论系统课第4节' },
    { name: '公文写作', detail: '听申论系统课第5节' },
    { name: '大作文', detail: '听申论系统课第6节' }
  ];
  if (dayNum <= 6) { const et = essayTopics[dayNum - 1]; tasks.push({ id: makeDailyId(dateStr, '申论', idx++), module: '申论', task: '听课：申论系统课 - ' + et.name, detail: et.detail, duration: '1.5h', completed: false, custom: false }); }
  else if (weekday === 3 || weekday === 6) { tasks.push({ id: makeDailyId(dateStr, '申论', idx++), module: '申论', task: '申论真题实战', detail: '选1套真题，限时150分钟', duration: '2.5h', completed: false, custom: false }); }
  else { tasks.push({ id: makeDailyId(dateStr, '申论', idx++), module: '申论', task: '申论素材积累 + 范文精读', detail: '精读1-2篇范文', duration: '40min', completed: false, custom: false }); }

  const qtyTopics = [
    { name: '工程问题', detail: '听高照基础课第1节；刷10题' },
    { name: '行程问题', detail: '听高照基础课第2节；刷10题' },
    { name: '经济利润', detail: '听高照基础课第3节；刷10题' },
    { name: '数量综合', detail: '听高照基础课第4节；刷10题' }
  ];
  if (dayNum >= 7 && dayNum <= 10) { const qi = dayNum - 7; const qt = qtyTopics[qi]; tasks.push({ id: makeDailyId(dateStr, '数量关系', idx++), module: '数量关系', task: '听课：高照基础课 - ' + qt.name, detail: qt.detail, duration: '1.25h', completed: false, custom: false }); }
  else if (dayNum > 10) { tasks.push({ id: makeDailyId(dateStr, '数量关系', idx++), module: '数量关系', task: '数量关系专项刷题 10题', detail: '优先做高频题型', duration: '20min', completed: false, custom: false }); }

  tasks.push({ id: makeDailyId(dateStr, '复盘', idx++), module: '复盘', task: '错题复盘 + 整理笔记', detail: '回顾今天所有错题', duration: '1.5h', completed: false, custom: false });
  tasks.push({ id: makeDailyId(dateStr, '常识时政', idx++), module: '常识/时政', task: '李梦娇常识口诀 + 时政积累', detail: '背诵1-2个常识口诀模块', duration: '1h', completed: false, custom: false });

  return tasks;
}

// ===== 数据持久化 =====
function loadTasks() { try { const s = localStorage.getItem('exam_planner_tasks'); if (s) tasksData = JSON.parse(s); } catch (e) { tasksData = {}; showToast('任务数据加载失败', 'error'); } }
function saveTasks() { localStorage.setItem('exam_planner_tasks', JSON.stringify(tasksData)); }
function getTasksForDate(d) { if (!tasksData[d]) { tasksData[d] = generateDailyTasks(d); saveTasks(); } return tasksData[d]; }

// ===== 渲染 =====
function render() {
  const dateStr = formatDate(currentDate);
  const tasks = getTasksForDate(dateStr);
  document.getElementById('dateDisplay').textContent = formatDateCN(currentDate);
  const dayNum = getDaysSinceStart(currentDate);
  const phase = getCurrentPhase(currentDate);
  let dayText = '';
  if (dayNum < 1) {
    dayText = '备考尚未开始';
  } else if (phase) {
    dayText = phase.name + '第 ' + dayNum + ' 天';
  } else {
    dayText = '基础阶段第 ' + dayNum + ' 天';
  }

  // 考试倒计时
  if (settings.examDate) {
    const examDate = new Date(settings.examDate);
    const today = new Date(formatDate(currentDate));
    const daysUntilExam = Math.ceil((examDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (daysUntilExam > 0) {
      dayText += ' | 距考试 ' + daysUntilExam + ' 天';
    } else if (daysUntilExam === 0) {
      dayText += ' | 今天考试！';
    }
  }

  document.getElementById('dayCount').textContent = dayText;

  let total = tasks.length, completed = 0;
  for (let i = 0; i < tasks.length; i++) { if (tasks[i].completed) completed++; }
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  document.getElementById('progressFill').style.width = pct + '%';
  document.getElementById('progressText').textContent = completed + ' / ' + total + ' 已完成 (' + pct + '%)';

  const groups = {};
  for (let i = 0; i < tasks.length; i++) { const m = tasks[i].module; if (!groups[m]) groups[m] = []; groups[m].push(tasks[i]); }

  const taskList = document.getElementById('taskList');
  if (tasks.length === 0) { taskList.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📝</div><div class="empty-state-text">今天没有任务，请检查设置中的开始日期</div></div>'; document.getElementById('stats').textContent = ''; return; }

  const moduleOrder = ['言语理解', '判断推理', '资料分析', '数量关系', '申论', '常识/时政', '复盘', '自定义'];
  let html = '';
  for (let mi = 0; mi < moduleOrder.length; mi++) {
    const mod = moduleOrder[mi]; if (!groups[mod]) continue;
    html += '<div class="task-group"><div class="task-group-header"><span class="task-group-dot"></span>' + escapeHtml(mod) + '</div>';
    for (let ti = 0; ti < groups[mod].length; ti++) {
      const task = groups[mod][ti];
      const cls = task.completed ? ' completed' : '';
      const detail = task.detail ? '<div class="task-detail">' + escapeHtml(task.detail) + '</div>' : '';
      const notesPreview = task.notes ? '<div class="task-notes-preview">' + escapeHtml(safeTruncate(task.notes, 50)) + '</div>' : '';
      const dur = task.duration ? '<span class="task-duration" title="点击开始计时">' + escapeHtml(task.duration) + '</span>' : '';
      var focusBtn = task.duration ? '<button class="btn-task-focus" data-id="' + task.id + '" title="专注计时">▶ 专注</button>' : '';
      var noteBtn = '<button class="task-note-toggle" data-id="' + task.id + '" title="笔记" type="button">📝</button>';
      const editBtn = task.custom ? '<button class="btn-task-action edit" data-id="' + task.id + '" title="编辑">✎</button>' : '';
      const delBtn = task.custom ? '<button class="btn-task-action delete" data-id="' + task.id + '" title="删除">🗑</button>' : '';
      var noteEditor = '<div class="task-note-editor" id="note-editor-' + task.id + '">' +
        '<textarea rows="2" placeholder="Markdown 笔记（支持 **粗体**、*斜体*、- 列表）">' + escapeHtml(task.notes || '') + '</textarea>' +
        '<div class="form-actions" style="margin-top:6px">' +
        '<button class="btn-cancel note-cancel" data-id="' + task.id + '" type="button">取消</button>' +
        '<button class="btn-submit note-save" data-id="' + task.id + '" type="button">保存</button>' +
        '</div>' +
        '<div class="task-note-preview">' + renderMarkdown(task.notes || '') + '</div>' +
        '</div>';
      html += '<div class="task-item' + cls + '" data-id="' + task.id + '">' +
        '<span class="drag-handle">⠿</span>' +
        '<div class="task-checkbox"></div>' +
        '<div class="task-content"><div class="task-name">' + escapeHtml(task.task) + '</div>' + detail + notesPreview +
        noteEditor +
        '</div>' +
        dur + focusBtn + noteBtn + '<div class="task-actions">' + editBtn + delBtn + '</div></div>';
    }
    html += '</div>';
  }
  taskList.innerHTML = html;

  document.getElementById('stats').textContent = dayNum >= 1 ? '第 ' + dayNum + ' 天' : '';
}

function toggleTask(id) { const t = tasksData[formatDate(currentDate)]; if (!t) return; for (let i = 0; i < t.length; i++) { if (t[i].id === id) { t[i].completed = !t[i].completed; saveTasks(); render(); return; } } }
function deleteTask(id) { const t = tasksData[formatDate(currentDate)]; if (!t) return; for (let i = 0; i < t.length; i++) { if (t[i].id === id) { t.splice(i, 1); saveTasks(); render(); showToast('任务已删除'); return; } } }

function openAddModal() { editingTaskId = null; document.getElementById('modalTitle').textContent = '添加任务'; document.getElementById('modalSubmit').textContent = '添加'; document.getElementById('taskForm').reset(); document.getElementById('modalOverlay').classList.add('active'); document.getElementById('taskName').focus(); }
function openEditModal(id) { const t = tasksData[formatDate(currentDate)]; if (!t) return; let task = null; for (let i = 0; i < t.length; i++) { if (t[i].id === id) { task = t[i]; break; } } if (!task) return; editingTaskId = id; document.getElementById('modalTitle').textContent = '编辑任务'; document.getElementById('modalSubmit').textContent = '保存'; document.getElementById('taskName').value = task.task; document.getElementById('taskModule').value = task.module; document.getElementById('taskDetail').value = task.detail || ''; document.getElementById('taskDuration').value = task.duration || ''; document.getElementById('taskNotes').value = task.notes || ''; document.getElementById('modalOverlay').classList.add('active'); }
function closeModal() { document.getElementById('modalOverlay').classList.remove('active'); editingTaskId = null; }
function handleSubmit(e) { e.preventDefault(); const name = document.getElementById('taskName').value.trim(); if (!name) return; const mod = document.getElementById('taskModule').value, detail = document.getElementById('taskDetail').value.trim(), dur = document.getElementById('taskDuration').value.trim(), notes = document.getElementById('taskNotes').value.trim(); const tasks = getTasksForDate(formatDate(currentDate)); if (editingTaskId) { for (let i = 0; i < tasks.length; i++) { if (tasks[i].id === editingTaskId) { tasks[i].task = name; tasks[i].module = mod; tasks[i].detail = detail; tasks[i].duration = dur; tasks[i].notes = notes; break; } } showToast('已更新', 'success'); } else { tasks.push({ id: generateId(), module: mod, task: name, detail: detail, duration: dur, completed: false, custom: true, notes: notes }); showToast('已添加', 'success'); } saveTasks(); closeModal(); render(); }

function loadSettings() { try { const s = localStorage.getItem('exam_planner_settings'); if (s) { const p = JSON.parse(s); for (const k in p) { if (p.hasOwnProperty(k)) settings[k] = p[k]; } } } catch (e) { showToast('设置数据加载失败', 'error'); } }
function saveSettings() { localStorage.setItem('exam_planner_settings', JSON.stringify(settings)); }
function applyTheme() {
  var root = document.documentElement;
  var theme = settings.theme || 'default';
  root.removeAttribute('data-theme');
  if (theme === 'green') {
    root.setAttribute('data-theme', 'green');
  } else if (theme === 'blue') {
    root.setAttribute('data-theme', 'blue');
  }
  // 自定义主色
  if (settings.themeColor) {
    root.style.setProperty('--accent', settings.themeColor);
    root.style.setProperty('--accent-dark', settings.themeColor + 'cc');
  } else {
    root.style.removeProperty('--accent');
    root.style.removeProperty('--accent-dark');
  }
}

function renderSettings() {
  document.getElementById('settingAutoStart').checked = settings.autoStart;
  document.getElementById('settingAlwaysOnTop').checked = settings.alwaysOnTop;
  document.getElementById('settingStartDate').value = settings.startDate;
  document.getElementById('settingExamDate').value = settings.examDate || '';
  document.getElementById('settingPhase').value = settings.phase;
  document.getElementById('settingAppName').value = settings.appName;
  document.getElementById('settingPeopleDailyUrl').value = settings.peopleDailyUrl;
  document.getElementById('settingBanyuetanUrl').value = settings.banyuetanUrl;
  document.getElementById('settingXuexiUrl').value = settings.xuexiUrl;
  document.getElementById('settingTheme').value = settings.theme || 'default';
  document.getElementById('settingThemeColor').value = settings.themeColor || '#4361ee';
  // 提醒设置
  var remindersStr = (settings.reminders || []).join(',');
  document.getElementById('settingReminders').value = remindersStr;
  updateLinks();
}
function openSettings() { renderSettings(); document.getElementById('settingsOverlay').classList.add('active'); }
function closeSettings() { document.getElementById('settingsOverlay').classList.remove('active'); }

function handleSettingChange(e) {
  const id = e.target.id, value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  switch (id) {
    case 'settingAutoStart': settings.autoStart = value; showToast(value ? '已开启开机自启动' : '已关闭开机自启动'); break;
    case 'settingAlwaysOnTop':
      settings.alwaysOnTop = value;
      tauriInvoke('plugin:window|set_always_on_top', { value: value });
      if (!isMobile()) {
        showToast(value ? '已开启窗口置顶' : '已关闭窗口置顶');
      }
      break;
    case 'settingStartDate': settings.startDate = value; tasksData = {}; localStorage.removeItem('exam_planner_tasks'); showToast('开始日期已更新'); break;
    case 'settingExamDate': settings.examDate = value; showToast(value ? '考试日期已设置' : '考试日期已清除'); break;
    case 'settingPhase': settings.phase = value; break;
    case 'settingAppName':
      settings.appName = value || '考公任务清单';
      document.title = settings.appName;
      tauriInvoke('plugin:window|set_title', { value: settings.appName });
      showToast('标题已更新');
      break;
    case 'settingPeopleDailyUrl': settings.peopleDailyUrl = value; break;
    case 'settingBanyuetanUrl': settings.banyuetanUrl = value; break;
    case 'settingXuexiUrl': settings.xuexiUrl = value; break;
    case 'settingTheme': settings.theme = value; applyTheme(); showToast('主题已切换'); break;
    case 'settingThemeColor': settings.themeColor = value; applyTheme(); break;
    case 'settingReminders':
      settings.reminders = value ? value.split(',').map(function(s) { return s.trim(); }).filter(Boolean) : [];
      showToast('提醒时间已设置');
      break;
  }
  saveSettings();
  updateLinks();
  render();
}

function resetAllData() { tasksData = {}; localStorage.removeItem('exam_planner_tasks'); render(); showToast('数据已重置', 'success'); }

// ===== 计划导入 =====
function updatePlanStatus() {
  const statusEl = document.getElementById('planStatus');
  const exportBtn = document.getElementById('btnExportPlan');
  const resetBtn = document.getElementById('btnResetPlan');
  const phaseSetting = document.getElementById('phaseSetting');
  if (studyPlan && studyPlan.phases && studyPlan.phases.length > 0) {
    const phaseNames = studyPlan.phases.map(function(p) { return p.name; }).join(' → ');
    statusEl.textContent = '已导入：' + phaseNames;
    statusEl.style.color = 'var(--success)';
    exportBtn.style.display = '';
    resetBtn.style.display = '';
    if (phaseSetting) phaseSetting.style.display = '';
  } else {
    statusEl.textContent = '当前使用默认计划';
    statusEl.style.color = '';
    exportBtn.style.display = 'none';
    resetBtn.style.display = 'none';
    if (phaseSetting) phaseSetting.style.display = 'none';
  }
}

function openImportModal() { document.getElementById('importOverlay').classList.add('active'); document.getElementById('importText').value = ''; document.getElementById('importPreview').style.display = 'none'; }
function closeImportModal() { document.getElementById('importOverlay').classList.remove('active'); }

function handleImportPlan() {
  const text = document.getElementById('importText').value.trim();
  if (!text) { showToast('请粘贴学习计划文本', 'error'); return; }

  const plan = parsePlan(text);
  if (!plan.phases || plan.phases.length === 0) {
    showToast('未能解析出阶段信息，请检查格式', 'error');
    return;
  }

  // 显示预览
  const previewEl = document.getElementById('importPreview');
  const contentEl = document.getElementById('importPreviewContent');
  let html = '';
  for (let i = 0; i < plan.phases.length; i++) {
    const p = plan.phases[i];
    html += '<div class="import-preview-phase">';
    html += '<div class="import-preview-phase-name">' + escapeHtml(p.name) + '（' + p.startMonth + '月-' + p.endMonth + '月）</div>';
    html += '<div class="import-preview-modules">';
    const modNames = Object.keys(p.modules);
    for (let j = 0; j < modNames.length; j++) {
      const mod = p.modules[modNames[j]];
      let info = escapeHtml(modNames[j]);
      if (mod.courseName) info += '：' + escapeHtml(mod.courseName);
      if (mod.courseDays) info += '（' + mod.courseDays + '天）';
      if (mod.dailyCount) info += '，每天' + mod.dailyCount + '题';
      html += info + '<br>';
    }
    html += '</div></div>';
  }
  contentEl.innerHTML = html;
  previewEl.style.display = '';

  // 保存计划
  studyPlan = plan;
  savePlan();
  tasksData = {};
  localStorage.removeItem('exam_planner_tasks');
  updatePlanStatus();
  render();
  closeImportModal();
  showToast('学习计划已导入', 'success');
}

function handleExportPlan() {
  if (!studyPlan) return;
  let text = '';
  for (let i = 0; i < studyPlan.phases.length; i++) {
    const p = studyPlan.phases[i];
    text += p.name + '（' + p.startMonth + '月—' + p.endMonth + '月）\n';
    const modNames = Object.keys(p.modules);
    for (let j = 0; j < modNames.length; j++) {
      const mod = p.modules[modNames[j]];
      let line = modNames[j] + '：';
      if (mod.courseName) line += '听' + mod.courseName;
      if (mod.courseDays) line += '（约' + mod.courseDays + '天）';
      if (mod.dailyCount) line += '，每天刷' + mod.dailyCount + '题';
      text += line + '\n';
    }
    text += '\n';
  }
  // 复制到剪贴板
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(function() { showToast('已复制到剪贴板', 'success'); });
  } else {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('已复制到剪贴板', 'success');
  }
}

function handleResetPlan() {
  studyPlan = null;
  savePlan();
  tasksData = {};
  localStorage.removeItem('exam_planner_tasks');
  updatePlanStatus();
  render();
  showToast('已恢复默认计划', 'success');
}

// ===== 数据备份与恢复 =====
function handleExportData() {
  const data = {
    version: 1,
    exportDate: new Date().toISOString(),
    settings: settings,
    tasksData: tasksData,
    studyPlan: studyPlan
  };
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '考公任务清单_备份_' + formatDate(new Date()) + '.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('数据已导出', 'success');
}

function handleImportData() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = function(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(ev) {
      try {
        const data = JSON.parse(ev.target.result);
        if (!data.version || !data.tasksData) {
          showToast('无效的备份文件', 'error');
          return;
        }
        // 恢复数据
        if (data.settings) {
          for (const k in data.settings) {
            if (data.settings.hasOwnProperty(k)) settings[k] = data.settings[k];
          }
          saveSettings();
        }
        if (data.studyPlan) {
          studyPlan = data.studyPlan;
          savePlan();
        }
        tasksData = data.tasksData;
        saveTasks();
        render();
        updateLinks();
        updatePlanStatus();
        showToast('数据已恢复（共 ' + Object.keys(data.tasksData).length + ' 天）', 'success');
      } catch (err) {
        showToast('文件解析失败：' + err.message, 'error');
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

// ===== 初始化 =====
function navigateDate(offset) {
  const newDate = new Date(currentDate);
  newDate.setDate(newDate.getDate() + offset);
  const minDate = new Date(settings.startDate);
  minDate.setDate(minDate.getDate() - 1);
  const maxDate = new Date();
  maxDate.setDate(maxDate.getDate() + 30);
  if (newDate < minDate || newDate > maxDate) return;
  currentDate = newDate;
  render();
  updateLinks();
}

document.addEventListener('DOMContentLoaded', function() {
  document.getElementById('prevDay').addEventListener('click', function() { navigateDate(-1); });
  document.getElementById('nextDay').addEventListener('click', function() { navigateDate(1); });

  document.getElementById('addTaskBtn').addEventListener('click', openAddModal);
  document.getElementById('timerBtn').addEventListener('click', openTimerModal);

  // 事件委托：任务列表点击（笔记/编辑/删除/计时/勾选统一处理）
  document.getElementById('taskList').addEventListener('click', function(e) {
    const editBtn = e.target.closest('.btn-task-action.edit');
    const delBtn = e.target.closest('.btn-task-action.delete');
    const focusBtn = e.target.closest('.btn-task-focus');
    const item = e.target.closest('.task-item');
    if (editBtn) { openEditModal(editBtn.dataset.id); return; }
    if (delBtn) { deleteTask(delBtn.dataset.id); return; }
    if (focusBtn) {
      var fid = focusBtn.dataset.id;
      var tasks = tasksData[formatDate(currentDate)];
      if (!tasks) return;
      for (var fi = 0; fi < tasks.length; fi++) {
        if (tasks[fi].id === fid) {
          startTimer(tasks[fi].task, tasks[fi].duration || '30min');
          return;
        }
      }
      return;
    }
    // 笔记相关：统一走委托分发（替代内联 onclick，移动端更可靠）
    const noteToggle = e.target.closest('.task-note-toggle');
    const noteCancel = e.target.closest('.note-cancel');
    const noteSave = e.target.closest('.note-save');
    if (noteToggle) { e.preventDefault(); toggleTaskNote(noteToggle.dataset.id); return; }
    if (noteCancel) { e.preventDefault(); closeTaskNote(noteCancel.dataset.id); return; }
    if (noteSave) { e.preventDefault(); saveTaskNote(noteSave.dataset.id); return; }
    // 点击时长直接启动计时
    var durEl = e.target.closest('.task-duration');
    if (durEl && item) {
      var nameEl = item.querySelector('.task-name');
      startTimer(nameEl ? nameEl.textContent : '', durEl.textContent);
      return;
    }
    // 点击笔记编辑器内部（textarea/预览）不勾选
    if (e.target.closest('.task-note-editor')) return;
    // 拖拽把手不勾选
    if (e.target.closest('.drag-handle')) return;
    // 如果任务笔记展开中，点击任务不勾选
    if (item) {
      var openEditor = item.querySelector('.task-note-editor.open');
      if (openEditor) return;
    }
    // 白名单排除：点击任何操作区域都不勾选任务
    const noToggleSelector = '.task-actions, .btn-task-focus, .task-note-toggle, .task-note-editor, .task-duration, .drag-handle';
    if (item && !e.target.closest(noToggleSelector)) {
      // 移动端防漂移：若 touchstart 按在交互按钮上，但 click 落到任务行（手指微移导致合成 click 漂移），不勾选
      if (item._notePressOnButton && e.target.closest('.task-item') === item) {
        item._notePressOnButton = false;
        return;
      }
      toggleTask(item.dataset.id);
    }
  });

  // 移动端防误触：按钮按下即阻止双击缩放/300ms 延迟（touch-action 已在 CSS 处理），
  // 并在 touchstart 时记录目标，若 click 落点偏离按钮（合成 click 漂移）则拦截勾选
  document.getElementById('taskList').addEventListener('touchstart', function(e) {
    const t = e.target.closest('.task-note-toggle, .btn-task-focus, .task-duration, .btn-task-action, .note-cancel, .note-save');
    // 记录按下时是否落在交互按钮上（供 click 阶段判断漂移）
    const taskItem = e.target.closest('.task-item');
    if (taskItem) {
      taskItem._notePressOnButton = !!t;
      taskItem._notePressTarget = t ? t.dataset.id : '';
    }
  }, { passive: true });
  document.getElementById('modalClose').addEventListener('click', closeModal);
  document.getElementById('modalCancel').addEventListener('click', closeModal);
  document.getElementById('taskForm').addEventListener('submit', handleSubmit);
  document.getElementById('modalOverlay').addEventListener('click', function(e) { if (e.target === e.currentTarget) closeModal(); });

  document.getElementById('settingsBtn').addEventListener('click', openSettings);
  document.getElementById('settingsClose').addEventListener('click', closeSettings);
  document.getElementById('settingsOverlay').addEventListener('click', function(e) { if (e.target === e.currentTarget) closeSettings(); });
  document.getElementById('settingAutoStart').addEventListener('change', handleSettingChange);
  document.getElementById('settingAlwaysOnTop').addEventListener('change', handleSettingChange);
  document.getElementById('settingStartDate').addEventListener('change', handleSettingChange);
  document.getElementById('settingExamDate').addEventListener('change', handleSettingChange);
  document.getElementById('settingPhase').addEventListener('change', handleSettingChange);
  document.getElementById('settingAppName').addEventListener('change', handleSettingChange);
  document.getElementById('settingPeopleDailyUrl').addEventListener('change', handleSettingChange);
  document.getElementById('settingBanyuetanUrl').addEventListener('change', handleSettingChange);
  document.getElementById('settingXuexiUrl').addEventListener('change', handleSettingChange);
  document.getElementById('settingReset').addEventListener('click', resetAllData);
  document.getElementById('btnExportData').addEventListener('click', handleExportData);
  document.getElementById('btnImportData').addEventListener('click', handleImportData);

  // 统计面板
  document.getElementById('stats').addEventListener('click', openStatsModal);
  document.getElementById('statsClose').addEventListener('click', closeStatsModal);
  document.getElementById('statsOverlay').addEventListener('click', function(e) { if (e.target === e.currentTarget) closeStatsModal(); });

  // 计时器按钮
  document.getElementById('timerPause').addEventListener('click', toggleTimerPause);
  document.getElementById('timerStop').addEventListener('click', stopTimer);
  document.getElementById('timerFullscreen').addEventListener('click', toggleFocusMode);

  // 计时器弹窗
  document.getElementById('timerModalClose').addEventListener('click', closeTimerModal);
  document.getElementById('timerModalOverlay').addEventListener('click', function(e) { if (e.target === e.currentTarget) closeTimerModal(); });
  document.getElementById('timerStartBtn').addEventListener('click', startCustomTimer);
  document.getElementById('pomodoroStartBtn').addEventListener('click', startPomodoro);
  // Tab 切换
  document.getElementById('timerTabs').addEventListener('click', function(e) {
    var tab = e.target.closest('.tab');
    if (!tab) return;
    document.querySelectorAll('#timerTabs .tab').forEach(function(t) { t.classList.remove('active'); });
    tab.classList.add('active');
    document.getElementById('timerTabCustom').style.display = tab.dataset.tab === 'custom' ? '' : 'none';
    document.getElementById('timerTabPomodoro').style.display = tab.dataset.tab === 'pomodoro' ? '' : 'none';
  });

  // 拖拽排序
  setupDragDrop();

  // 计时器支持——复用上方 #taskList 事件委托中的逻辑
  // （已通过第一个 handler 处理 .task-duration 的排除和计时启动）

  // 计划导入
  document.getElementById('btnImportPlan').addEventListener('click', openImportModal);
  document.getElementById('btnExportPlan').addEventListener('click', handleExportPlan);
  document.getElementById('btnResetPlan').addEventListener('click', handleResetPlan);
  document.getElementById('importClose').addEventListener('click', closeImportModal);
  document.getElementById('importCancel').addEventListener('click', closeImportModal);
  document.getElementById('importSubmit').addEventListener('click', handleImportPlan);
  document.getElementById('importOverlay').addEventListener('click', function(e) { if (e.target === e.currentTarget) closeImportModal(); });

  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') { if (document.getElementById('importOverlay').classList.contains('active')) closeImportModal(); else if (document.getElementById('settingsOverlay').classList.contains('active')) closeSettings(); else if (document.getElementById('statsOverlay').classList.contains('active')) closeStatsModal(); else if (document.getElementById('modalOverlay').classList.contains('active')) closeModal(); }
    if (e.key === 'ArrowLeft') { navigateDate(-1); }
    if (e.key === 'ArrowRight') { navigateDate(1); }
  });

  loadSettings();
  loadPlan();
  loadTasks();
  render();
  updateLinks();
  updatePlanStatus();
  applyTheme();
  document.title = settings.appName;
  tauriInvoke('plugin:window|set_title', { value: settings.appName });
  tauriInvoke('plugin:window|set_always_on_top', { value: settings.alwaysOnTop });

  // 学习提醒定时器
  var reminderFired = {};
  setInterval(function() {
    if (!settings.reminders || settings.reminders.length === 0) return;
    var now = new Date();
    var timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    for (var i = 0; i < settings.reminders.length; i++) {
      if (settings.reminders[i] === timeStr && !reminderFired[timeStr]) {
        reminderFired[timeStr] = true;
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('学习提醒', { body: '到学习时间了！加油！' });
        }
        showToast('⏰ 学习时间到！', 'success');
      }
    }
  }, 30000);
  // 每分钟清理过期的 fired 标记
  setInterval(function() {
    var now = new Date();
    var currentMinute = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    for (var t in reminderFired) {
      if (t !== currentMinute) delete reminderFired[t];
    }
  }, 60000);
});
