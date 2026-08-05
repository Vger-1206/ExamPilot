# ExamPilot 考公任务清单

> 公务员考试备考任务清单 | Tauri v2 构建 | 支持 Windows 桌面 + Android 手机/平板 | 无需联网服务器

**ExamPilot** 是一款专为国考/省考备考设计的任务清单应用。它能根据你的备考计划，按日期自动生成每日学习任务，覆盖行测五大模块（言语理解、判断推理、资料分析、数量关系、常识时政）和申论。支持导入任意学习计划文本，自动解析阶段和模块，让备考进度一目了然。数据全部本地存储，隐私安全，离线可用。

## 为什么选择 ExamPilot

| 痛点 | ExamPilot 的解决方式 |
|------|---------------------|
| 备考计划难以落地执行 | 按日期自动生成每日任务，打开即用 |
| 不知道今天该学什么 | 课程进度跟踪 + 刷题量自动分配 |
| 计划调整后任务混乱 | 导入新计划自动重新规划 |
| 学习记录容易丢失 | 本地持久化 + 一键导出备份 |
| 手机/平板看不了任务 | 可打包成 APK，手机上同步使用 |
| 桌面工具太多太杂 | 悬浮窗置顶，一个窗口搞定 |

## 功能特性

### 跨平台运行
- **Windows 桌面端**：安装包 / 便携版，支持悬浮窗置顶
- **Android 手机/平板**：打包为 APK，`arm64-v8a` 架构，离线可用

### 智能任务生成
根据设定的开始日期，自动计算备考天数，按阶段（基础 → 强化 → 冲刺）分配每日任务。课程进度精确到每一节课，刷题量按模块独立计算。

### 学习计划导入
粘贴你的学习计划文本，系统自动解析：
- **阶段识别** — 基础阶段、强化阶段、冲刺阶段及对应月份
- **模块提取** — 言语理解、判断推理、资料分析、数量关系、申论
- **课程解析** — 课程名称、课时天数、每日刷题量

导入后每日任务自动按计划生成，切换日期时显示当前阶段名称。

### 任务管理
- 点击复选框标记完成，进度实时统计
- 自定义添加/编辑/删除任务（支持拖拽排序）
- 按模块分组展示，一目了然
- **Markdown 笔记**：每个任务可记录学习心得，支持 **粗体**、*斜体*、列表、行内代码

### 学习计时器
- 点击任务时长标签即可启动倒计时
- 支持自定义计时和**番茄钟**（专注/休息循环）
- 计时结束自动提示，专注时长计入统计

### 学习统计面板
- 连续打卡天数、总完成率
- 各模块进度柱状图
- 近 7 天学习趋势
- 专注时长统计（今日/本周/模块分布）

### 其他
- **人民日报在线阅读**：一键打开当日人民日报网页版
- **考试倒计时**：设置考试日期，顶部实时显示剩余天数
- **学习提醒**：自定义时间段系统通知
- **数据备份**：一键导出/导入 JSON 备份
- **键盘快捷键**：`←`/`→` 切换日期，`Esc` 关闭弹窗

## 安装使用

### 方式一：直接下载

从 [Releases](https://github.com/Vger-1206/ExamPilot/releases) 页面下载：

**桌面端（Windows）**
- 安装包 `*_x64-setup.exe` — 双击安装，创建桌面快捷方式
- 便携版 `ExamPilot-Portable.exe` — 双击直接运行，无需安装

**Android**
- `ExamPilot-arm64-release.apk` — 下载后传到手机安装（需允许"安装未知来源应用"），适配 arm64-v8a 架构的主流手机/平板

### 方式二：从源码构建

**前置要求：**
- [Rust](https://rustup.rs/)
- [Node.js](https://nodejs.org/) + [pnpm](https://pnpm.io/)

```bash
# 安装依赖
pnpm install

# 开发模式（桌面）
pnpm tauri dev
```

#### 构建桌面端（Windows）

需要 Visual Studio Build Tools（MSVC）或 MSYS2/MinGW：

```powershell
# 构建安装包
pnpm build:desktop

# 或直接使用 Tauri CLI
pnpm tauri build
```

构建产物位于 `src-tauri/target/release/` 目录。

#### 构建 Android APK

需要：
- Android SDK + NDK（本机路径可被 Tauri CLI 自动检测）
- Rust Android target：`rustup target add aarch64-linux-android`

```powershell
# debug 版（调试用）
pnpm build:android

# release 版（体积小，自动签名，可直接安装）
powershell -ExecutionPolicy Bypass -File build.ps1 -Release

# 自定义签名（正式发布）
powershell -ExecutionPolicy Bypass -File build.ps1 -Release -Keystore "你的keystore路径" -KeystorePass "密码" -KeyAlias "别名"

# 构建并自动安装到已连接设备
powershell -ExecutionPolicy Bypass -File build.ps1 -Install
```

APK 产物位于 `src-tauri/gen/android/app/build/outputs/apk/arm64/` 目录。

## 学习计划导入格式

支持自由格式的中文学习计划文本，系统会自动识别阶段和模块：

```
基础阶段（7月—8月）
行测：
言语理解：听郭熙精讲（约6天），每天刷20题
判断推理：听花生十三系统课（约6天），每天刷30题
资料分析：听高照3+2（约6天），每天刷20题
数量关系：听高照基础课（约4天），每天刷10题
申论：
听申论系统课（约6天）

强化阶段（9月—10月）
行测：
言语理解：每天刷30题
判断推理：每天刷30题
资料分析：每天刷20题
数量关系：每天刷10题
申论：
每周做2套申论真题

冲刺阶段（11月—考前）
行测：每周至少3套行测真题
申论：每周2套申论真题
```

## 项目结构

```
ExamPilot/
├── src/                        # 前端
│   ├── index.html              # 主页面
│   ├── styles.css              # 样式（CSS 变量主题，响应式适配手机/平板/桌面）
│   └── app.js                  # 核心逻辑（任务生成、计划解析、笔记、计时器、统计）
├── src-tauri/                  # Tauri 后端
│   ├── src/lib.rs              # Tauri 命令（URL 打开等）
│   ├── tauri.conf.json         # 窗口配置（置顶、尺寸）
│   ├── capabilities/           # 权限声明
│   └── gen/android/            # Android 工程（构建产物，不入库）
├── build.ps1                   # Android APK 构建脚本（支持 -Release 自动签名）
├── build-desktop.ps1           # 桌面端构建脚本
└── package.json
```

## 技术栈

| 层 | 技术 |
|----|------|
| 桌面框架 | Tauri v2（Rust 后端） |
| Android | Tauri Android（WebView，arm64-v8a） |
| 前端 | 原生 HTML / CSS / JavaScript（零框架） |
| 数据存储 | localStorage（本地持久化，无需服务器） |
| 构建脚本 | PowerShell（`build.ps1` / `build-desktop.ps1`） |

## FAQ

**Q: 任务列表为空？**
A: 检查设置中的「基础阶段开始日期」是否正确。

**Q: 如何切换到强化/冲刺阶段的任务？**
A: 导入学习计划后，切换日期到对应月份，任务会自动按阶段生成。

**Q: 窗口置顶不生效？**
A: 打开设置，切换一次「窗口置顶」开关即可。

**Q: 手机版数据会丢失吗？**
A: 数据保存在应用本地。卸载应用会清除数据，建议定期用「导出备份」保存。

**Q: APK 能装到所有手机吗？**
A: 当前 APK 为 `arm64-v8a` 架构，覆盖绝大多数 2017 年后的手机/平板。旧款 32 位设备或模拟器可能需要其他架构包。

**Q: 如何恢复默认计划？**
A: 设置 → 学习计划 → 恢复默认。

## License

MIT
