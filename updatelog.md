# Translator MC 更新日志

## v2.3.0 — 2027-01-01

**新增「游戏版本」页：自动识别本地游戏版本与资源，勾选后一键导入并翻译**

- 侧边栏与项目页新增「游戏版本」入口：自动扫描 %APPDATA%\.minecraft 与启动器实例，也支持手动添加游戏目录
- 左侧列出识别到的每个版本：MC 版本、加载器（Fabric / Forge / NeoForge / Quilt / LiteLoader / 原版）、版本类型（正式版 / 快照 / 旧版等）、是否版本隔离、模组 / 资源包 / 光影包数量
- 点选任意版本即可在右侧查看它的模组、资源包、光影包：名称、版本、类型、资源包格式、文件名、Mod ID、大小、语言文件数量，以及是否包含可翻译文本
- 支持按组或整体全选、勾选需要翻译的资源，点击「导入并翻译所选」：自动新建项目、导入所选资源并直接开始 AI 翻译，完成后进入翻译工作区
- 自动识别 PCL 的版本隔离与启动器实例各自独立的 mods / resourcepacks / shaderpacks 目录
- 损坏或无法读取的资源会标出「读取失败」，不会中断整次扫描

**New "Game Versions" page: detect local Minecraft versions and resources, then import and translate in one click**

- New "Game Versions" entry in the sidebar and on the Projects page: automatically scans %APPDATA%\.minecraft and launcher instances, and lets you add a custom game directory
- Left-hand list shows every detected version: Minecraft version, loader (Fabric / Forge / NeoForge / Quilt / LiteLoader / vanilla), version type (release / snapshot / old beta or alpha), whether the version is isolated, and how many mods / resource packs / shader packs it has
- Pick any version to see its mods, resource packs and shader packs on the right: name, version, type, resource-pack format, file name, mod ID, size, number of language files, and whether it contains translatable text
- Select resources individually or by group, then click "Import and translate selected": a new project is created, the selected resources are imported and AI translation starts right away, landing in the translation workspace when done
- Automatically honours PCL per-version isolation and launcher instances with their own mods / resourcepacks / shaderpacks directories
- Unreadable or corrupt resources are marked "Failed to read" without aborting the whole scan

---

## v2.2.0 — 2026-11-28

**设置里支持多提供商：可同时保存多个 AI 接口，随时一键切换**

- 设置新增「AI 提供商」：可添加多个提供商，每个提供商有自己的供应商 ID、名称、接口地址、API Key 与模型
- 内置预设：硅基流动、ChatGPT、Gemini、OpenRouter、DeepSeek、智谱 GLM、Moonshot、Ollama、LM Studio，也支持自定义接口
- 翻译页工具栏新增「提供商」下拉框：添加两个及以上提供商后，可一键切换，翻译与审校立刻使用新配置
- 提供商 ID 与名称可随时修改；ID 必须唯一，填写重复时会立即提示
- 旧版本的单提供商配置会在首次启动时自动迁移，不用重新填写
- 换服务商只需点一下，无需再重新输入地址与密钥
- 修复「重新翻译」不按勾选执行的问题：勾选几条就只重翻这几条，一条都没勾时提示并重翻全部
- 「重新翻译」现在会跳过翻译记忆缓存，真正重新请求模型（之前会命中记忆直接复用旧译文）

**Multiple AI providers in Settings — save several endpoints and switch with one click**

- New "AI Providers" section: add multiple providers, each with its own provider ID, name, endpoint, API key and model
- Built-in presets: SiliconFlow, ChatGPT, Gemini, OpenRouter, DeepSeek, Zhipu GLM, Moonshot, Ollama, LM Studio, plus custom endpoints
- New "Provider" dropdown in the translation toolbar: with two or more providers saved, switch with one click and the new API config applies to translation and review immediately
- Provider ID and name can be edited at any time; IDs must be unique and duplicates are flagged right away
- An existing single-provider config is migrated automatically on first launch
- Switch providers with one click instead of re-entering the endpoint and API key
- Fixed "Retranslate" ignoring the selection: it now only retranslates the checked entries, and asks before retranslating everything when nothing is checked
- "Retranslate" now bypasses the translation-memory cache and really calls the model again

---

## v2.1.2 — 2026-11-07

**修复了一些问题**

- 修复翻译与 AI 审校请求发送失败的问题：部分服务商会报「请求体为空 / unexpected end of JSON input」，现在能正常翻译
- 清除译文改为按勾选清除：勾了哪些只清哪些，一条都没勾才清全部
- 翻译页工具栏的「导入/导出」改名为「导出」——这个按钮本来就只做导出
- 说明气泡会按位置自动收进窗口，靠近边缘时不再被裁掉
- 没勾选条目就点「翻译」时，会提示先勾选，不再静默跑出「翻译完成 0 条」

---

## v2.1.1 — 2026-10-27

**修复了一些问题**

- 修复自定义接口「测试连接」「刷新模型列表」在部分网络环境下失败、报错看不懂的问题：现在会直接说明是地址不通、连接被拒绝，还是密钥无效
- 修复 AI 审校忽略勾选的问题：勾了哪些就只审哪些，一条都没勾才审全部
- 网络请求改用系统网络设置，配置了代理或使用企业证书的电脑也能正常使用

---

## v2.1.0 — 2026-10-07

**新增「更新」功能：软件内直接下载并打开新版本**

- 更新检查同时支持 GitHub 与 GitCode 两个来源，任意一端有新版本都会在左下角提示
- 每次启动自动检查更新，之后每 10 分钟自动检查一次
- 点「查看详情」弹出更新详情：新版本号、最近一次提交、完整更新内容（文字过长可用滚轮滚动）
- 可选择更新来源（GitHub / GitCode）与安装包类型（exe 安装版 / zip 便携版），并支持「记住本次设置」
- 更新前可选择导出备份用户配置（设置、术语表、翻译记忆）
- 软件内下载安装包：显示进度条、下载速度、已下载 / 总大小，支持断点续传与随时取消
- 更新过程自动隐藏主界面、只保留更新进度窗口；取消或关闭窗口即可回到主界面
- 下载完成后自动打开安装包（exe）或压缩包（zip），随后**直接退出软件**，把后续交给安装程序
- 检查更新与下载改用系统网络设置，自动识别代理，公司或校园网环境同样可用
- 检查更新不会再被单边网络问题拖慢：一条通道不通时立刻改用另一条，整次检查不超过 10 秒
- 两端版本相同时优先选择上次实际用过的下载源，不再默认引向较慢的一端
- 下载过慢（平均低于 100KB/s 持续 15 秒）或失败时，自动改用另一端重试
- 下载失败会自动重试（最多 3 次）；仍然失败时提供「重试 / 打开下载页 / 打开文件夹」三条出路
- 下载前检查磁盘剩余空间，空间不足时提前告知，而不是下到一半才失败
- 更新进度窗口会按屏幕缩放与分辨率自动补足尺寸，不同电脑上都能完整显示、无滚动条
- 设置界面新增「检查更新」按钮与「导入配置」功能
- 导出的配置文件中的接口密钥使用 Windows 账户加密，仅同一台电脑的同一个账户可恢复

---

## v2.0.0 — 2026-10-01

**界面全面改版：按新版设计稿重做全部界面**

- 全新视觉：亮色 / 暗色两套主题，界面更统一、层级更清楚
- 窗口改为无边框样式，顶栏重新设计
- 侧边栏重做：项目信息卡、分组导航、检查更新
- 翻译页重做：操作栏、搜索与筛选、翻译表格更清晰易读
- 设置界面重新分区：接口配置 / 翻译偏好 / 高级设置，新增「测试连接」，温度改为滑动条
- 其余界面同步改版：项目、术语表、翻译记忆、历史、开发者日志、导入 / 导出
- 新增「检查更新」：有新版本时在侧边栏提示
- 主题切换加入过渡动画

---

## v1.7.6 — 2026-09-19

**更新了部分位置的图标**

**修复了侧边栏「工具」标题重复的问题**

---

## v1.7.5 — 2026-09-19

**修复了一些已知问题**

---

## v1.7.1 — 2026-08-28

**翻译解析修复**

- `json-repair.ts` 重写 LLM 响应解析：新增 `collectLeavesFromNode` + `resolveValue`，支持从嵌套结构恢复被 LLM 错误拆分的点号 key（如 `"value.info0.0"` 被嵌套为 `{"value":{"info0":{"0":"..."}}}`）
- `service.ts` 传入 `requestedKeys` 过滤，只接受请求列表中的 key，过滤掉中间层级的虚假路径
- 修复 `AI 未返回 key "value.info0.0" 的译文` 错误

---

## v1.6.0 — 2026-08-25

**任务控制与设置界面改进**

- 修复翻译/审校任务的取消按钮失效问题：`TaskController` 新增 `onCancel` 回调，传递 `AbortSignal` 给 LLM 请求层，取消时立即中止未完成的网络请求
- 修复暂停/继续按钮不生效问题：状态变化时立即推送进度，界面实时响应
- 设置界面「模型」字段改为下拉选择 + 手动输入双模式，刷新后显示可用模型列表
- 新增超时处理：60 秒超时后自动抛出错误，不再无限等待

---

## v1.5.1 — 2026-08-25

**文件夹导入递归扫描 mod jar**

- 导入文件夹时自动递归扫描 `.jar` 文件内部的语言文件（`assets/*/lang/` 路径）
- 导出时自动剥离 jar 包路径前缀，资源包路径从 `mods/x.jar!assets/xenon/lang/en_us.lang` 还原为 `assets/xenon/lang/en_us.lang`
- 避免字节码/贴图被错误提取

---

## v1.5.0 — 2026-08-25

**跳过空占位符条目**

- 过滤空源文本条目（如 shader 语言文件中的 `value.info0.0=`），避免对空白内容发起无意义的 LLM 请求
- 修复因此导致的「AI 未返回译文」误报

---

## v1.4.0 — 2026-08-25

**修复点号 key 嵌套问题**

- `json-repair.ts` 新增 `flattenTranslations`，处理 LLM 将字面量点号 key（如 `"value.info0.0"`）错误嵌套为多级对象的情况
- `prompts.ts` 系统提示词增加明确警告：key 是完整字符串，不能按 `.` 拆分成多级嵌套对象

---

## v1.3.0 — 2026-08-21

**导出命名格式变更**

- 导出的汉化资源包命名改为 `<原模组名称>transistor.zip`（如 `sodium-test-modtransistor.zip`）
- 非法字符（`\ / : * ? " < > |`）自动替换为 `_`

---

## v1.2.0 — 2026-08-18

**数据库持久化修复**

- 修复数据库损坏问题：保存逻辑改为串行队列 + 原子写（先写 `.tmp` 再 `rename`），杜绝定时器与 `persistNow` 并发写同一文件导致半写损坏
- 数据库 integrity 检查通过，所有表结构完整保留

---

## v1.1.0 — 2026-08-17

**初始正式版**

- 拖放导入修复：使用 Electron 官方 `webUtils.getPathForFile()` 替代已废弃的 `File.path`
- 拖放区域扩大到整个首页（原为虚线框）
- 新增 logo.png（左上角长条）和 logo2.jpg（方形图标）
- 自定义 `.tmhelp` 帮助格式（TMHP 魔数 + XOR 0x5A），应用内 modal 打开
- API Key 使用 Electron `safeStorage`（Windows DPAPI）加密存储
- 远程 README/LICENSE 保留用户自有版本，不覆盖
- `package.json` name 保持 `game-localizer`，数据库保持 `gamelocalizer.db`
- 打包前自动清理残留 `Translator MC.exe` 进程
- `build:win` 自动执行 `scripts/build-help.js`
- 版本归档至 `versions/<大版本>/<小版本>/`，`release/` 只留最新版本

---

## v1.0.0-alpha — 2026-08-17

**Alpha 测试版**

- 首次发布，包含基础导入、翻译、导出功能
