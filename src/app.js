// ===== 工具函数 =====
function formatDate(date) {
  var y = date.getFullYear();
  var m = String(date.getMonth() + 1).padStart(2, '0');
  var d = String(date.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

function formatDateCN(date) {
  var m = date.getMonth() + 1;
  var d = date.getDate();
  var weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  return m + '月' + d + '日 周' + weekdays[date.getDay()];
}

function generateId() {
  return 'custom_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
}

// ===== Toast =====
function showToast(message, type) {
  type = type || 'info';
  var toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = 'toast ' + type;
  void toast.offsetWidth;
  toast.classList.add('show');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(function() { toast.classList.remove('show'); }, 2500);
}

// ===== 配置 =====
var settings = {
  autoStart: false,
  alwaysOnTop: true,
  startDate: formatDate(new Date()),
  phase: 'basic',
  appName: '考公任务清单',
  peopleDailyUrl: 'https://paper.people.com.cn/rmrb/pc/layout/202607/20/node_01.html',
  banyuetanUrl: 'http://www.banyuetan.org/',
  xuexiUrl: 'https://www.xuexi.cn/'
};

// ===== 状态 =====
var currentDate = new Date();
var tasksData = {};
var editingTaskId = null;
var studyPlan = null; // null = 使用默认计划

// ===== 学习计划持久化 =====
function loadPlan() { try { var s = localStorage.getItem('exam_planner_plan'); if (s) studyPlan = JSON.parse(s); } catch (e) { studyPlan = null; } }
function savePlan() { if (studyPlan) localStorage.setItem('exam_planner_plan', JSON.stringify(studyPlan)); else localStorage.removeItem('exam_planner_plan'); }

// ===== 解析学习计划 =====
function parsePlan(text) {
  var lines = text.split('\n');
  var phases = [];
  var currentPhase = null;
  var currentSection = ''; // '行测' or '申论'

  var monthMap = {'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10,'十一':11,'十二':12};

  function parseMonth(s) {
    s = s.trim();
    if (monthMap[s]) return monthMap[s];
    var m = s.match(/(\d{1,2})/);
    return m ? parseInt(m[1]) : 0;
  }

  // 模块名匹配
  var modulePatterns = [
    { name: '言语理解', patterns: ['言语理解', '言语'] },
    { name: '判断推理', patterns: ['判断推理', '判断', '图推'] },
    { name: '资料分析', patterns: ['资料分析', '资料'] },
    { name: '数量关系', patterns: ['数量关系', '数量'] },
    { name: '申论', patterns: ['申论'] },
    { name: '常识/时政', patterns: ['常识', '时政'] }
  ];

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!line) continue;

    // 检测阶段头：XX阶段（M月—N月）
    var phaseMatch = line.match(/(.{2,6}阶段)[（(]?\s*(\S+?)[—\-~～至]\s*(\S+?)[）)]?/);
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
    var moduleMatch = line.match(/^(言语理解|判断推理|资料分析|数量关系|资料)[：:](.+)/);
    if (moduleMatch) {
      var moduleName = moduleMatch[1];
      if (moduleName === '资料') moduleName = '资料分析';
      var desc = moduleMatch[2];

      var moduleConfig = { type: 'course', topics: [] };

      // 提取课程名
      var courseMatch = desc.match(/听(.+?)(?:系统课|精讲|基础课|3\+2|课)/);
      if (courseMatch) moduleConfig.courseName = courseMatch[1];
      else {
        var altMatch = desc.match(/听(\S+?)(?:[（(]|，|,|约|每天|$)/);
        if (altMatch) moduleConfig.courseName = altMatch[1];
      }

      // 提取天数
      var daysMatch = desc.match(/(?:约)?(\d+)天/);
      if (daysMatch) moduleConfig.courseDays = parseInt(daysMatch[1]);

      // 提取每天刷题数
      var countMatch = desc.match(/每天刷(\d+)题/);
      if (countMatch) moduleConfig.dailyCount = parseInt(countMatch[1]);

      // 提取开始天数偏移
      var startDayMatch = desc.match(/第(\d+)天开始/);
      if (startDayMatch) moduleConfig.startDay = parseInt(startDayMatch[1]);

      currentPhase.modules[moduleName] = moduleConfig;
      continue;
    }

    // 申论模块（不在 moduleMatch 里，因为格式不同）
    if (currentSection === '申论' || (currentPhase && !currentPhase.modules['申论'] && /申论/.test(line))) {
      if (!currentPhase.modules['申论']) {
        currentPhase.modules['申论'] = { type: 'course', courseName: '申论系统课', courseDays: 6 };
      }
      var essayDaysMatch = line.match(/(?:约)?(\d+)天/);
      if (essayDaysMatch) currentPhase.modules['申论'].courseDays = parseInt(essayDaysMatch[1]);
      continue;
    }

    // 冲刺阶段的行测/申论整体描述
    if (currentPhase.name && currentPhase.name.indexOf('冲刺') >= 0) {
      if (/行测/.test(line)) {
        var sprintMockMatch = line.match(/每周至少(\d+)套/);
        currentPhase.modules['行测'] = { type: 'mock', weeklyTests: sprintMockMatch ? parseInt(sprintMockMatch[1]) : 3 };
      }
      if (/申论/.test(line) && !currentPhase.modules['申论']) {
        currentPhase.modules['申论'] = { type: 'mock', weeklyTests: 2 };
      }
    }
  }

  // 公共模块（每个阶段都有）
  for (var p = 0; p < phases.length; p++) {
    if (!phases[p].modules['常识/时政']) {
      phases[p].modules['常识/时政'] = { type: 'daily' };
    }
  }

  return { phases: phases };
}

// ===== 根据日期获取当前阶段 =====
function getCurrentPhase(date) {
  if (!studyPlan || !studyPlan.phases || studyPlan.phases.length === 0) return null;
  var month = date.getMonth() + 1;
  for (var i = 0; i < studyPlan.phases.length; i++) {
    var p = studyPlan.phases[i];
    if (month >= p.startMonth && month <= p.endMonth) return p;
  }
  // 如果不在任何阶段范围内，返回第一个或最后一个
  if (month < studyPlan.phases[0].startMonth) return studyPlan.phases[0];
  return studyPlan.phases[studyPlan.phases.length - 1];
}

// ===== 获取阶段内第几天 =====
function getDayInPhase(date, phase) {
  var startDate = new Date(settings.startDate);
  var phaseStart = new Date(date.getFullYear(), phase.startMonth - 1, 1);
  var effectiveStart = startDate > phaseStart ? startDate : phaseStart;
  var diff = date.getTime() - effectiveStart.getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24)) + 1;
}

// ===== 更新链接 =====
function updateLinks() {
  var now = new Date();
  var y = now.getFullYear();
  var m = String(now.getMonth() + 1).padStart(2, '0');
  var d = String(now.getDate()).padStart(2, '0');
  var ym = String(y) + m;

  var todayUrl = 'https://paper.people.com.cn/rmrb/pc/layout/' + ym + '/' + d + '/node_01.html';

  var btnOnline = document.getElementById('btnOnlineView');
  var btnPeopleDaily = document.getElementById('btnPeopleDaily');
  if (btnOnline) btnOnline.href = todayUrl;
  if (btnPeopleDaily) btnPeopleDaily.href = todayUrl;

  // 设置页面测试链接
  var testOnline = document.getElementById('testPeopleDailyUrl');
  var testBanyuetan = document.getElementById('testBanyuetanUrl');
  var testXuexi = document.getElementById('testXuexiUrl');
  if (testOnline) testOnline.href = todayUrl;
  if (testBanyuetan) testBanyuetan.href = settings.banyuetanUrl;
  if (testXuexi) testXuexi.href = settings.xuexiUrl;
}

// ===== 天数计算 =====
function getDaysSinceStart(date) {
  var startDate = new Date(settings.startDate);
  var diff = date.getTime() - startDate.getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24)) + 1;
}

// ===== 生成每日任务 =====
function generateDailyTasks(dateStr) {
  var date = new Date(dateStr);
  var dayNum = getDaysSinceStart(date);
  if (dayNum < 1) return [];
  var tasks = [];
  var weekday = date.getDay();

  // 如果有导入的计划，使用计划生成
  var phase = getCurrentPhase(date);
  if (phase) {
    return generateTasksFromPlan(date, dayNum, weekday, phase);
  }

  // 默认计划
  return generateDefaultTasks(date, dayNum, weekday);
}

// ===== 从导入计划生成任务 =====
function generateTasksFromPlan(date, dayNum, weekday, phase) {
  var tasks = [];
  var dayInPhase = getDayInPhase(date, phase);
  var modules = phase.modules;

  // 常识/时政（每天都做）
  if (modules['常识/时政']) {
    tasks.push({ id: 'daily_0', module: '常识/时政', task: '晨读：人民日报评论 + 成语积累', detail: '精读1-2篇人民日报评论员文章，摘抄3-5个高频成语', duration: '1h', completed: false, custom: false });
  }

  // 言语理解
  if (modules['言语理解']) {
    var cfg = modules['言语理解'];
    if (cfg.type === 'course' && cfg.courseDays && dayInPhase <= cfg.courseDays) {
      var topics = ['逻辑填空', '片段阅读', '语句排序', '语句衔接', '混搭填空', '言语综合'];
      var topicIdx = Math.min(dayInPhase - 1, topics.length - 1);
      var courseName = cfg.courseName || '精讲';
      tasks.push({ id: 'daily_1', module: '言语理解', task: '听课：' + courseName + ' - ' + topics[topicIdx], detail: '听' + courseName + '第' + dayInPhase + '节；刷' + (cfg.dailyCount || 20) + '题', duration: '1.5h', completed: false, custom: false });
    } else {
      var count = cfg.dailyCount || 20;
      tasks.push({ id: 'daily_1', module: '言语理解', task: '言语理解专项刷题 ' + count + '题', detail: '粉笔5000题/真题，限时' + Math.round(count * 0.75) + '分钟', duration: '30min', completed: false, custom: false });
    }
  }

  // 判断推理
  if (modules['判断推理']) {
    var cfg = modules['判断推理'];
    if (cfg.type === 'course' && cfg.courseDays && dayInPhase <= cfg.courseDays) {
      var courseName = cfg.courseName || '花生十三';
      var topics = ['逻辑判断', '定义判断', '类比推理', '排列组合', '加强削弱', '判断综合'];
      var topicIdx = Math.min(dayInPhase - 1, topics.length - 1);
      tasks.push({ id: 'daily_2', module: '判断推理', task: '听课：' + courseName + ' - ' + topics[topicIdx], detail: '听' + courseName + '第' + dayInPhase + '节；刷' + (cfg.dailyCount || 30) + '题', duration: '1.5h', completed: false, custom: false });
    } else {
      var count = cfg.dailyCount || 30;
      tasks.push({ id: 'daily_2', module: '判断推理', task: '判断推理专项刷题 ' + count + '题', detail: '混合题型，限时' + Math.round(count) + '分钟', duration: '40min', completed: false, custom: false });
    }
  }

  // 资料分析
  if (modules['资料分析']) {
    var cfg = modules['资料分析'];
    var startDay = cfg.startDay || 1;
    if (cfg.type === 'course' && cfg.courseDays && dayInPhase >= startDay && dayInPhase < startDay + cfg.courseDays) {
      var courseName = cfg.courseName || '高照3+2';
      var topics = ['增长率', '增长量', '比重', '倍数与比值', '平均数', '资料综合'];
      var topicIdx = Math.min(dayInPhase - startDay, topics.length - 1);
      tasks.push({ id: 'daily_3', module: '资料分析', task: '听课：' + courseName + ' - ' + topics[topicIdx], detail: '听' + courseName + '第' + (topicIdx + 1) + '节；刷' + (cfg.dailyCount || 20) + '题', duration: '45min', completed: false, custom: false });
    } else if (dayInPhase >= startDay) {
      var count = cfg.dailyCount || 20;
      tasks.push({ id: 'daily_3', module: '资料分析', task: '资料分析专项刷题 ' + count + '题', detail: '限时' + Math.round(count * 1) + '分钟完成', duration: '30min', completed: false, custom: false });
    }
  }

  // 数量关系
  if (modules['数量关系']) {
    var cfg = modules['数量关系'];
    var startDay = cfg.startDay || 1;
    if (cfg.type === 'course' && cfg.courseDays && dayInPhase >= startDay && dayInPhase < startDay + cfg.courseDays) {
      var courseName = cfg.courseName || '高照基础课';
      var topics = ['工程问题', '行程问题', '经济利润', '数量综合'];
      var topicIdx = Math.min(dayInPhase - startDay, topics.length - 1);
      tasks.push({ id: 'daily_5', module: '数量关系', task: '听课：' + courseName + ' - ' + topics[topicIdx], detail: '听' + courseName + '第' + (topicIdx + 1) + '节；刷' + (cfg.dailyCount || 10) + '题', duration: '1.25h', completed: false, custom: false });
    } else if (dayInPhase >= startDay) {
      var count = cfg.dailyCount || 10;
      tasks.push({ id: 'daily_5', module: '数量关系', task: '数量关系专项刷题 ' + count + '题', detail: '优先做高频题型', duration: '20min', completed: false, custom: false });
    }
  }

  // 申论
  if (modules['申论']) {
    var cfg = modules['申论'];
    if (cfg.type === 'course' && cfg.courseDays && dayInPhase <= cfg.courseDays) {
      var topics = ['归纳概括', '提出对策', '综合分析', '贯彻执行', '公文写作', '大作文'];
      var topicIdx = Math.min(dayInPhase - 1, topics.length - 1);
      var courseName = cfg.courseName || '申论系统课';
      tasks.push({ id: 'daily_4', module: '申论', task: '听课：' + courseName + ' - ' + topics[topicIdx], detail: '听' + courseName + '第' + (topicIdx + 1) + '节', duration: '1.5h', completed: false, custom: false });
    } else if (cfg.type === 'mock') {
      if (weekday === 3 || weekday === 6) {
        tasks.push({ id: 'daily_4', module: '申论', task: '申论真题实战', detail: '选1套真题，限时150分钟', duration: '2.5h', completed: false, custom: false });
      } else {
        tasks.push({ id: 'daily_4', module: '申论', task: '申论素材积累 + 范文精读', detail: '精读1-2篇范文', duration: '40min', completed: false, custom: false });
      }
    } else {
      if (weekday === 3 || weekday === 6) {
        tasks.push({ id: 'daily_4', module: '申论', task: '申论真题实战', detail: '选1套真题，限时150分钟', duration: '2.5h', completed: false, custom: false });
      } else {
        tasks.push({ id: 'daily_4', module: '申论', task: '申论素材积累 + 范文精读', detail: '精读1-2篇范文', duration: '40min', completed: false, custom: false });
      }
    }
  }

  // 冲刺阶段：行测模拟
  if (modules['行测'] && modules['行测'].type === 'mock') {
    if (weekday !== 0) { // 每天都做模拟
      tasks.push({ id: 'daily_6', module: '行测', task: '行测真题模拟', detail: '严格计时，完整一套行测真题', duration: '2h', completed: false, custom: false });
    }
  }

  // 复盘（每天都做）
  if (!modules['行测'] || modules['行测'].type !== 'mock') {
    tasks.push({ id: 'daily_6', module: '复盘', task: '错题复盘 + 整理笔记', detail: '回顾今天所有错题', duration: '1.5h', completed: false, custom: false });
  }

  // 常识/时政（每天第二条）
  if (modules['常识/时政']) {
    tasks.push({ id: 'daily_7', module: '常识/时政', task: '李梦娇常识口诀 + 时政积累', detail: '背诵1-2个常识口诀模块', duration: '1h', completed: false, custom: false });
  }

  return tasks;
}

// ===== 默认任务生成 =====
function generateDefaultTasks(date, dayNum, weekday) {
  var tasks = [];

  tasks.push({ id: 'daily_0', module: '常识/时政', task: '晨读：人民日报评论 + 成语积累', detail: '精读1-2篇人民日报评论员文章，摘抄3-5个高频成语', duration: '1h', completed: false, custom: false });

  var speechTopics = [
    { name: '逻辑填空', detail: '听郭熙精讲第1节；刷20题' },
    { name: '片段阅读', detail: '听郭熙精讲第2节；刷20题' },
    { name: '语句排序', detail: '听郭熙精讲第3节；刷15题' },
    { name: '语句衔接', detail: '听郭熙精讲第4节；刷15题' },
    { name: '混搭填空', detail: '听郭熙精讲第5节；刷20题' },
    { name: '言语综合', detail: '听郭熙精讲第6节；刷30题' }
  ];
  if (dayNum <= 6) { var t = speechTopics[dayNum - 1]; tasks.push({ id: 'daily_1', module: '言语理解', task: '听课：郭熙精讲 - ' + t.name, detail: t.detail, duration: '1.5h', completed: false, custom: false }); }
  else { tasks.push({ id: 'daily_1', module: '言语理解', task: '言语理解专项刷题 20题', detail: '粉笔5000题/真题，限时15分钟', duration: '30min', completed: false, custom: false }); }

  var judgeHT = [
    { name: '逻辑判断', detail: '听花生十三第1节；刷30题' },
    { name: '定义判断', detail: '听花生十三第2节；刷25题' },
    { name: '类比推理', detail: '听花生十三第3节；刷25题' },
    { name: '排列组合', detail: '听花生十三第4节；刷20题' },
    { name: '加强削弱', detail: '听花生十三第5节；刷30题' },
    { name: '判断综合', detail: '听花生十三第6节；刷35题' }
  ];
  var judgeLF = [
    { name: '图形推理基础', detail: '听龙飞图推第1节；刷20题' },
    { name: '图形推理进阶', detail: '听龙飞图推第2节；刷25题' },
    { name: '图形推理综合', detail: '听龙飞图推第3节；刷30题' }
  ];
  if (dayNum <= 6) { var jt = judgeHT[dayNum - 1]; tasks.push({ id: 'daily_2', module: '判断推理', task: '听课：花生十三 - ' + jt.name, detail: jt.detail, duration: '1.5h', completed: false, custom: false }); }
  else if (dayNum <= 9) { var jf = judgeLF[dayNum - 7]; tasks.push({ id: 'daily_2', module: '判断推理', task: '听课：龙飞图推 - ' + jf.name, detail: jf.detail, duration: '1.5h', completed: false, custom: false }); }
  else { tasks.push({ id: 'daily_2', module: '判断推理', task: '判断推理专项刷题 30题', detail: '混合题型，限时30分钟', duration: '40min', completed: false, custom: false }); }

  var dataTopics = [
    { name: '增长率', detail: '听高照3+2第1节；刷15题' },
    { name: '增长量', detail: '听高照3+2第2节；刷15题' },
    { name: '比重', detail: '听高照3+2第3节；刷20题' },
    { name: '倍数与比值', detail: '听高照3+2第4节；刷15题' },
    { name: '平均数', detail: '听高照3+2第5节；刷15题' },
    { name: '资料综合', detail: '听高照3+2第6节；刷20题' }
  ];
  if (dayNum >= 4 && dayNum <= 15) { var di = Math.min(dayNum - 4, 5); var dt = dataTopics[di]; tasks.push({ id: 'daily_3', module: '资料分析', task: '听课：高照3+2 - ' + dt.name, detail: dt.detail, duration: '45min', completed: false, custom: false }); }
  else if (dayNum > 15) { tasks.push({ id: 'daily_3', module: '资料分析', task: '资料分析专项刷题 20题', detail: '限时20分钟完成', duration: '30min', completed: false, custom: false }); }

  var essayTopics = [
    { name: '归纳概括', detail: '听申论系统课第1节' },
    { name: '提出对策', detail: '听申论系统课第2节' },
    { name: '综合分析', detail: '听申论系统课第3节' },
    { name: '贯彻执行', detail: '听申论系统课第4节' },
    { name: '公文写作', detail: '听申论系统课第5节' },
    { name: '大作文', detail: '听申论系统课第6节' }
  ];
  if (dayNum <= 6) { var et = essayTopics[dayNum - 1]; tasks.push({ id: 'daily_4', module: '申论', task: '听课：申论系统课 - ' + et.name, detail: et.detail, duration: '1.5h', completed: false, custom: false }); }
  else if (weekday === 3 || weekday === 6) { tasks.push({ id: 'daily_4', module: '申论', task: '申论真题实战', detail: '选1套真题，限时150分钟', duration: '2.5h', completed: false, custom: false }); }
  else { tasks.push({ id: 'daily_4', module: '申论', task: '申论素材积累 + 范文精读', detail: '精读1-2篇范文', duration: '40min', completed: false, custom: false }); }

  var qtyTopics = [
    { name: '工程问题', detail: '听高照基础课第1节；刷10题' },
    { name: '行程问题', detail: '听高照基础课第2节；刷10题' },
    { name: '经济利润', detail: '听高照基础课第3节；刷10题' },
    { name: '数量综合', detail: '听高照基础课第4节；刷10题' }
  ];
  if (dayNum >= 7 && dayNum <= 10) { var qi = dayNum - 7; var qt = qtyTopics[qi]; tasks.push({ id: 'daily_5', module: '数量关系', task: '听课：高照基础课 - ' + qt.name, detail: qt.detail, duration: '1.25h', completed: false, custom: false }); }
  else if (dayNum > 10) { tasks.push({ id: 'daily_5', module: '数量关系', task: '数量关系专项刷题 10题', detail: '优先做高频题型', duration: '20min', completed: false, custom: false }); }

  tasks.push({ id: 'daily_6', module: '复盘', task: '错题复盘 + 整理笔记', detail: '回顾今天所有错题', duration: '1.5h', completed: false, custom: false });
  tasks.push({ id: 'daily_7', module: '常识/时政', task: '李梦娇常识口诀 + 时政积累', detail: '背诵1-2个常识口诀模块', duration: '1h', completed: false, custom: false });

  return tasks;
}

// ===== 数据持久化 =====
function loadTasks() { try { var s = localStorage.getItem('exam_planner_tasks'); if (s) tasksData = JSON.parse(s); } catch (e) { tasksData = {}; } }
function saveTasks() { localStorage.setItem('exam_planner_tasks', JSON.stringify(tasksData)); }
function getTasksForDate(d) { if (!tasksData[d]) { tasksData[d] = generateDailyTasks(d); saveTasks(); } return tasksData[d]; }

// ===== 渲染 =====
function render() {
  var dateStr = formatDate(currentDate);
  var tasks = getTasksForDate(dateStr);
  document.getElementById('dateDisplay').textContent = formatDateCN(currentDate);
  var dayNum = getDaysSinceStart(currentDate);
  var phase = getCurrentPhase(currentDate);
  if (dayNum < 1) {
    document.getElementById('dayCount').textContent = '备考尚未开始';
  } else if (phase) {
    document.getElementById('dayCount').textContent = phase.name + '第 ' + dayNum + ' 天';
  } else {
    document.getElementById('dayCount').textContent = '基础阶段第 ' + dayNum + ' 天';
  }

  var total = tasks.length, completed = 0;
  for (var i = 0; i < tasks.length; i++) { if (tasks[i].completed) completed++; }
  var pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  document.getElementById('progressFill').style.width = pct + '%';
  document.getElementById('progressText').textContent = completed + ' / ' + total + ' 已完成 (' + pct + '%)';

  var groups = {};
  for (var i = 0; i < tasks.length; i++) { var m = tasks[i].module; if (!groups[m]) groups[m] = []; groups[m].push(tasks[i]); }

  var taskList = document.getElementById('taskList');
  if (tasks.length === 0) { taskList.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📝</div><div class="empty-state-text">今天没有任务</div></div>'; document.getElementById('stats').textContent = ''; return; }

  var moduleOrder = ['言语理解', '判断推理', '资料分析', '数量关系', '申论', '常识/时政', '复盘', '自定义'];
  var html = '';
  for (var mi = 0; mi < moduleOrder.length; mi++) {
    var mod = moduleOrder[mi]; if (!groups[mod]) continue;
    html += '<div class="task-group"><div class="task-group-header"><span class="task-group-dot"></span>' + mod + '</div>';
    for (var ti = 0; ti < groups[mod].length; ti++) {
      var task = groups[mod][ti];
      var cls = task.completed ? ' completed' : '';
      var detail = task.detail ? '<div class="task-detail">' + task.detail + '</div>' : '';
      var dur = task.duration ? '<span class="task-duration">' + task.duration + '</span>' : '';
      var editBtn = task.custom ? '<button class="btn-task-action edit" data-id="' + task.id + '" title="编辑">✎</button>' : '';
      var delBtn = task.custom ? '<button class="btn-task-action delete" data-id="' + task.id + '" title="删除">🗑</button>' : '';
      html += '<div class="task-item' + cls + '" data-id="' + task.id + '"><div class="task-checkbox"></div><div class="task-content"><div class="task-name">' + task.task + '</div>' + detail + '</div>' + dur + '<div class="task-actions">' + editBtn + delBtn + '</div></div>';
    }
    html += '</div>';
  }
  taskList.innerHTML = html;

  var items = taskList.querySelectorAll('.task-item');
  for (var i = 0; i < items.length; i++) { (function(el) { el.addEventListener('click', function(e) { if (e.target.closest('.task-actions')) return; toggleTask(el.dataset.id); }); })(items[i]); }
  var editBtns = taskList.querySelectorAll('.btn-task-action.edit');
  for (var i = 0; i < editBtns.length; i++) { (function(b) { b.addEventListener('click', function(e) { e.stopPropagation(); openEditModal(b.dataset.id); }); })(editBtns[i]); }
  var delBtns = taskList.querySelectorAll('.btn-task-action.delete');
  for (var i = 0; i < delBtns.length; i++) { (function(b) { b.addEventListener('click', function(e) { e.stopPropagation(); deleteTask(b.dataset.id); }); })(delBtns[i]); }

  document.getElementById('stats').textContent = dayNum >= 1 ? '第 ' + dayNum + ' 天' : '';
}

function toggleTask(id) { var t = tasksData[formatDate(currentDate)]; if (!t) return; for (var i = 0; i < t.length; i++) { if (t[i].id === id) { t[i].completed = !t[i].completed; saveTasks(); render(); return; } } }
function deleteTask(id) { var t = tasksData[formatDate(currentDate)]; if (!t) return; for (var i = 0; i < t.length; i++) { if (t[i].id === id) { t.splice(i, 1); saveTasks(); render(); showToast('任务已删除'); return; } } }

function openAddModal() { editingTaskId = null; document.getElementById('modalTitle').textContent = '添加任务'; document.getElementById('modalSubmit').textContent = '添加'; document.getElementById('taskForm').reset(); document.getElementById('modalOverlay').classList.add('active'); document.getElementById('taskName').focus(); }
function openEditModal(id) { var t = tasksData[formatDate(currentDate)]; if (!t) return; var task = null; for (var i = 0; i < t.length; i++) { if (t[i].id === id) { task = t[i]; break; } } if (!task) return; editingTaskId = id; document.getElementById('modalTitle').textContent = '编辑任务'; document.getElementById('modalSubmit').textContent = '保存'; document.getElementById('taskName').value = task.task; document.getElementById('taskModule').value = task.module; document.getElementById('taskDetail').value = task.detail || ''; document.getElementById('taskDuration').value = task.duration || ''; document.getElementById('modalOverlay').classList.add('active'); }
function closeModal() { document.getElementById('modalOverlay').classList.remove('active'); editingTaskId = null; }
function handleSubmit(e) { e.preventDefault(); var name = document.getElementById('taskName').value.trim(); if (!name) return; var mod = document.getElementById('taskModule').value, detail = document.getElementById('taskDetail').value.trim(), dur = document.getElementById('taskDuration').value.trim(); var tasks = getTasksForDate(formatDate(currentDate)); if (editingTaskId) { for (var i = 0; i < tasks.length; i++) { if (tasks[i].id === editingTaskId) { tasks[i].task = name; tasks[i].module = mod; tasks[i].detail = detail; tasks[i].duration = dur; break; } } showToast('已更新', 'success'); } else { tasks.push({ id: generateId(), module: mod, task: name, detail: detail, duration: dur, completed: false, custom: true }); showToast('已添加', 'success'); } saveTasks(); closeModal(); render(); }

function loadSettings() { try { var s = localStorage.getItem('exam_planner_settings'); if (s) { var p = JSON.parse(s); for (var k in p) { if (p.hasOwnProperty(k)) settings[k] = p[k]; } } } catch (e) {} }
function saveSettings() { localStorage.setItem('exam_planner_settings', JSON.stringify(settings)); }
function renderSettings() {
  document.getElementById('settingAutoStart').checked = settings.autoStart;
  document.getElementById('settingAlwaysOnTop').checked = settings.alwaysOnTop;
  document.getElementById('settingStartDate').value = settings.startDate;
  document.getElementById('settingPhase').value = settings.phase;
  document.getElementById('settingAppName').value = settings.appName;
  document.getElementById('settingPeopleDailyUrl').value = settings.peopleDailyUrl;
  document.getElementById('settingBanyuetanUrl').value = settings.banyuetanUrl;
  document.getElementById('settingXuexiUrl').value = settings.xuexiUrl;
  updateLinks();
}
function openSettings() { renderSettings(); document.getElementById('settingsOverlay').classList.add('active'); }
function closeSettings() { document.getElementById('settingsOverlay').classList.remove('active'); }

function handleSettingChange(e) {
  var id = e.target.id, value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  switch (id) {
    case 'settingAutoStart': settings.autoStart = value; showToast(value ? '已开启开机自启动' : '已关闭开机自启动'); break;
    case 'settingAlwaysOnTop':
      settings.alwaysOnTop = value;
      if (window.__TAURI_INTERNALS__) {
        window.__TAURI_INTERNALS__.invoke('plugin:window|set_always_on_top', { value: value });
      }
      showToast(value ? '已开启窗口置顶' : '已关闭窗口置顶');
      break;
    case 'settingStartDate': settings.startDate = value; tasksData = {}; localStorage.removeItem('exam_planner_tasks'); showToast('开始日期已更新'); break;
    case 'settingPhase': settings.phase = value; break;
    case 'settingAppName':
      settings.appName = value || '考公任务清单';
      document.title = settings.appName;
      if (window.__TAURI_INTERNALS__) {
        window.__TAURI_INTERNALS__.invoke('plugin:window|set_title', { value: settings.appName });
      }
      showToast('标题已更新');
      break;
    case 'settingPeopleDailyUrl': settings.peopleDailyUrl = value; break;
    case 'settingBanyuetanUrl': settings.banyuetanUrl = value; break;
    case 'settingXuexiUrl': settings.xuexiUrl = value; break;
  }
  saveSettings();
  updateLinks();
  render();
}

function resetAllData() { tasksData = {}; localStorage.removeItem('exam_planner_tasks'); render(); showToast('数据已重置', 'success'); }

// ===== 计划导入 =====
function updatePlanStatus() {
  var statusEl = document.getElementById('planStatus');
  var exportBtn = document.getElementById('btnExportPlan');
  var resetBtn = document.getElementById('btnResetPlan');
  if (studyPlan && studyPlan.phases && studyPlan.phases.length > 0) {
    var phaseNames = studyPlan.phases.map(function(p) { return p.name; }).join(' → ');
    statusEl.textContent = '已导入：' + phaseNames;
    statusEl.style.color = 'var(--success)';
    exportBtn.style.display = '';
    resetBtn.style.display = '';
  } else {
    statusEl.textContent = '当前使用默认计划';
    statusEl.style.color = '';
    exportBtn.style.display = 'none';
    resetBtn.style.display = 'none';
  }
}

function openImportModal() { document.getElementById('importOverlay').classList.add('active'); document.getElementById('importText').value = ''; document.getElementById('importPreview').style.display = 'none'; }
function closeImportModal() { document.getElementById('importOverlay').classList.remove('active'); }

function handleImportPlan() {
  var text = document.getElementById('importText').value.trim();
  if (!text) { showToast('请粘贴学习计划文本', 'error'); return; }

  var plan = parsePlan(text);
  if (!plan.phases || plan.phases.length === 0) {
    showToast('未能解析出阶段信息，请检查格式', 'error');
    return;
  }

  // 显示预览
  var previewEl = document.getElementById('importPreview');
  var contentEl = document.getElementById('importPreviewContent');
  var html = '';
  for (var i = 0; i < plan.phases.length; i++) {
    var p = plan.phases[i];
    html += '<div class="import-preview-phase">';
    html += '<div class="import-preview-phase-name">' + p.name + '（' + p.startMonth + '月-' + p.endMonth + '月）</div>';
    html += '<div class="import-preview-modules">';
    var modNames = Object.keys(p.modules);
    for (var j = 0; j < modNames.length; j++) {
      var mod = p.modules[modNames[j]];
      var info = modNames[j];
      if (mod.courseName) info += '：' + mod.courseName;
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
  var text = '';
  for (var i = 0; i < studyPlan.phases.length; i++) {
    var p = studyPlan.phases[i];
    text += p.name + '（' + p.startMonth + '月—' + p.endMonth + '月）\n';
    var modNames = Object.keys(p.modules);
    for (var j = 0; j < modNames.length; j++) {
      var mod = p.modules[modNames[j]];
      var line = modNames[j] + '：';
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
    var ta = document.createElement('textarea');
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

// ===== 初始化 =====
document.addEventListener('DOMContentLoaded', function() {
  document.getElementById('prevDay').addEventListener('click', function() { currentDate.setDate(currentDate.getDate() - 1); render(); updateLinks(); });
  document.getElementById('nextDay').addEventListener('click', function() { currentDate.setDate(currentDate.getDate() + 1); render(); updateLinks(); });

  document.getElementById('addTaskBtn').addEventListener('click', openAddModal);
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
  document.getElementById('settingPhase').addEventListener('change', handleSettingChange);
  document.getElementById('settingAppName').addEventListener('change', handleSettingChange);
  document.getElementById('settingPeopleDailyUrl').addEventListener('change', handleSettingChange);
  document.getElementById('settingBanyuetanUrl').addEventListener('change', handleSettingChange);
  document.getElementById('settingXuexiUrl').addEventListener('change', handleSettingChange);
  document.getElementById('settingReset').addEventListener('click', resetAllData);

  // 计划导入
  document.getElementById('btnImportPlan').addEventListener('click', openImportModal);
  document.getElementById('btnExportPlan').addEventListener('click', handleExportPlan);
  document.getElementById('btnResetPlan').addEventListener('click', handleResetPlan);
  document.getElementById('importClose').addEventListener('click', closeImportModal);
  document.getElementById('importCancel').addEventListener('click', closeImportModal);
  document.getElementById('importSubmit').addEventListener('click', handleImportPlan);
  document.getElementById('importOverlay').addEventListener('click', function(e) { if (e.target === e.currentTarget) closeImportModal(); });

  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') { if (document.getElementById('importOverlay').classList.contains('active')) closeImportModal(); else if (document.getElementById('settingsOverlay').classList.contains('active')) closeSettings(); else if (document.getElementById('modalOverlay').classList.contains('active')) closeModal(); }
    if (e.key === 'ArrowLeft') { currentDate.setDate(currentDate.getDate() - 1); render(); updateLinks(); }
    if (e.key === 'ArrowRight') { currentDate.setDate(currentDate.getDate() + 1); render(); updateLinks(); }
  });

  loadSettings();
  loadPlan();
  loadTasks();
  render();
  updateLinks();
  updatePlanStatus();
  document.title = settings.appName;
  if (window.__TAURI_INTERNALS__) {
    window.__TAURI_INTERNALS__.invoke('plugin:window|set_title', { value: settings.appName });
    window.__TAURI_INTERNALS__.invoke('plugin:window|set_always_on_top', { value: settings.alwaysOnTop });
  }
});
