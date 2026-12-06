# Inertia Dial 工单与交接 — 实盘证据报告

分支：`gsb_solo_547_1` ｜ 基线提交 `90d959e Build original Inertia Dial baseline`
本次在原普通页 `index.html` 上新增「工单与交接」面板、390px 交接页 `handoff.html`、
390px 夹座首读交接页 `catcher.html`，以及纯逻辑模块 `src/plan.mjs`、
`src/handoff-record.mjs`、`src/reading.mjs`、`src/panel-orders.mjs`，并扩展
`src/catcher.mjs`、`src/ui.mjs`、`style.css`。原有 30 个测试全部保留，新增 27 个，
**`npm test`：57/57 通过**。

浏览器实证由 `tools/evidence_run.py` 驱动本机捆绑 Chromium（Playwright）完成，
结果 **64 项断言全部通过、0 个页面脚本错误**；机器可读结果见 `EVIDENCE.json`，
全部产物哈希见 `manifest.json`，完整性/篡改校验见 `integrity.json`。

---

## 1. 沿用的真实盘面与落账规则（未改物理）

- 盘半径 `rim = 4`，本盘目标接点 `latch = (1, −2)`（盘轴坐标）。
- 每一拍以**该拍开始时**的盘轴角 `t` 把本地方向推力转到世界：
  `impulse = R(t)·push_local`（`src/dial.mjs:14`，四分之一转离散旋转，与基线一致）。
- 先改世界速度再按世界速度移位置：`v' = v + impulse`，`p' = p + v'`。
- 空拍 `wait` 推力为 `(0,0)`，但照常 `t+1` 并按当前世界速度漂移。
- 结果 `‖p'‖² > 16` 时 `tick` 抛错且**原 state 不变、不落账**；UI 捕获后只显示原因，
  日志不追加。边界 `‖p‖=4` 允许接触（如 `(4,0)`）。
- 盘轴量由 `q = R(−t)p`、`u = R(−t)v` 得到（`local()`）。

## 2. 同起点轮廓的 Glide / Slip：各导旧图，各走真实第一空拍

两卡起点轮廓完全相同：`p=(1,0)`、旧图标记 `oldMark()={radius:4,position:[1,0],turn:0}`。
浏览器中分别选择 Launcher、点击原导出按钮 **Old dial PNG**（同一条
`paint → canvas.toDataURL() → download` 原导出路径），再 **Mount puck → Drift**
走真实第一拍：

| 卡 | 旧图 SHA-256（前12） | Tick | 世界位置 p | 世界速度 v | 盘位 q=R(−1)p | 盘速 u=R(−1)v |
|---|---|---|---|---|---|---|
| Glide | `9095f62e…`（两文件字节完全相同） | 1 | **(2, 0)** | **(1, 0)** | **(0, −2)** | **(0, −1)** |
| Slip  | 同上 | 1 | **(1, 1)** | **(0, 1)** | **(1, −1)** | **(1, 0)** |

- 旧图：`png/dial-old-glide.png`、`png/dial-old-slip.png`（均为 312×312 真 PNG，字节一致）。
- 第一拍当前盘面导出：`png/dial-current-glide-beat1.png`、`png/dial-current-slip-beat1.png`；
  截图：`screenshots/glide-beat1.png`、`screenshots/slip-beat1.png`。
- 逐拍 CSV：`csv/glide-first-beat.csv`、`csv/slip-first-beat.csv`；
  结构化对照：`orders/first-beat-comparison.json`。
- 结论：同一张旧轮廓图之后，仅一个真实空拍就使两卡的**真实位置与速度在世界系和盘系
  都明显不同**，页面 figures、Canvas 朝向与日志行一致（64 项断言中 S1 共 7 项全过）。

## 3. 共同首用 Glide 的真实第一空拍；从它开续的全部办法

所有工单的共同开头固定为 Glide 挂载后的真实第一空拍（指令 `wait`，tick 1）：

```
t=1  p=(2,0)  v=(1,0)  q=(0,-2)  u=(0,-1)   （工单原首）
```

`src/plan.mjs` 从该检查点做穷尽 DFS（5 拍 horizons、5 个本地方向指令、
越界动作直接剪枝不落账、到达 `q=(1,−2)` 即终止以保证“首次真到为终点”）。
普通上限 **追加 ≤ 5 拍、真实非空推 ≤ 5** 下共 **8 条合法办法**：

| 追加拍 b | 非空推 p | 追加指令序列（本地，按拍首盘轴转世界） | 首到 tick | 判定 |
|---|---|---|---|---|
| 3 | 3 | `north → north → south` | 4 | **最快 / 不被支配** |
| 4 | 2 | `north → wait → wait → north` | 5 | **最省推 / 不被支配** |
| 4 | 3 | `north → south → east → wait` | 5 | 可行（被支配） |
| 4 | 3 | `north → wait → west → south` | 5 | 可行（被支配） |
| 5 | 3 | `north → wait → south → north → wait` | 6 | 可行（被支配） |
| 5 | 4 | `north → east → wait → north → south` | 6 | 可行（被支配） |
| 5 | 4 | `north → south → south → south → wait` | 6 | 可行（被支配） |
| 5 | 4 | `wait → east → south → north → north` | 6 | 可行（被支配） |

Pareto（最小化 `(追加拍, 非空推)`）边界恰为两点：**(3,3) 最快** 与 **(4,2) 最省推**；
其余 6 条均被这两点之一支配。普通页「工单与交接」表实时渲染全部 8 行、Pareto 行高亮、
徽章标注 `最快 / 最省推 / 不被支配`（见 `screenshots/wo-normal-solved.png`）。
权威枚举：`orders/plan-normal.json`；工单原首带标记原件：
`orders/opening-original.json`（模块导出）与 `orders/work-order-opening-ui.json`
（点击页面 **导工单原首（Glide 第一空拍）** 按钮的真实下载）。

### 收紧档 3 拍 / 2 推：无合法解，原因明确，首档保留

`orders/plan-tight.json` 与页面红色原因框（`screenshots/wo-tight-no-solution.png`）给出：

1. **拍数瓶颈**：≤3 追加拍内唯一能首次真到 `(1,−2)` 的办法是
   `北 N → 北 N → 南 S`，追加 3 拍但含 **3 次真实非空推**，超过 2 推上限；
2. **推数瓶颈**：全盘最省推办法 `北 N → 空拍 → 空拍 → 北 N` 只用 **2 次非空推**，
   但需要追加 **4 拍**，超过 3 拍上限；
3. 两条 Pareto 边界点 `(3拍,3推)`、`(4拍,2推)` 都不在上限矩形 `(≤3,≤2)` 内，
   故收紧档**没有合法解**。

UI 处置（均经浏览器断言）：收紧档下 **开出续单按钮禁用**、两条路线实跑按钮禁用、
两个 390px 交接链接置灰且 `pointer-events:none` 并拦截点击；表内显示
“本档无合法办法：不能开续单，也不能签收。” 切回**普通档 (5,5) 重新求解后一切恢复**
（`screenshots/wo-normal-restored.png`），即“首档留着”。

## 4. 两条路线的真实交接：第一追加推存原件 → 390px 页实控续完 → 签收

两条选中办法的第一追加动作都是 `north`（其前是共同空拍），所以主页面检查点完全相同：
日志指令 `[wait, north]`，tick 2，`p=(2,0), v=(0,0), q=(−2,0)`，检查点原件 mark
`4e1aa142`。浏览器流程（脚本 `tools/evidence_run.py` S2）：

1. 普通页选普通档 → 实盘枚举求解 → **开出续单**；
2. 点路线卡「本页实控跑到第一追加推」：面板通过**点击页面真实控件**
   （`#card=glide` → `#load` → `button[data-command=wait]` → `button[data-command=north]`）
   走完共同首空拍与第一追加推，真实日志到 tick 2
   （截图 `screenshots/wo-fastest-checkpoint-index.png`、`wo-frugal-checkpoint-index.png`）；
3. 点原 Journal 栏 **Save motion** 导出带 FNV 标记、可重放校验的原件：
   `orders/fastest-checkpoint.json`、`orders/frugal-checkpoint.json`
   （两者 SHA-256 **完全相同**，已断言）；同时存检查点 CSV；
4. 新开 **视口 390×844** 的独立页 `handoff.html?route=fastest|frugal`
   （断言 `window.innerWidth===390`），用真实文件输入 `#ho-open` 加载原件；
   页面经 `archive.restore` 校验标记、逐拍向量与源卡后恢复状态，
   并显示检查点后应实点的指令；
5. 在 390 页点击真实方向按钮走完剩余指令：
   - 最快：`north → south`，到 **tick 4**，终态 `p=q=(1,−2)`，`v=u=(−1,−1)`
     （`screenshots/handoff-fastest-done-390.png`）；
   - 最省推：`wait → wait → north`，到 **tick 5**，终态 `q=(1,−2)`，`u=(1,0)`
     （`screenshots/handoff-frugal-done-390.png`）；
6. 点 **签收本续单**：`src/handoff-record.mjs` 重新执行
   `restore(原件)` + 全序列比对 + 首次到盘扫描 + 实计数与 5/5 上限校验，
   通过后下载带标记回执：
   - `orders/signoff-fastest.json`：**追加 3 拍 / 真实非空推 3 / 首到 tick 4**；
   - `orders/signoff-frugal.json`：**追加 4 拍 / 真实非空推 2 / 首到 tick 5**。
   页面签收文案与截图 `handoff-{route}-signed-390.png` 留存。
7. 390 页另导出全程 CSV 与完成原件：
   `csv/route-fastest-full.csv`（与短件 `csv/short-track.csv` 逐字节同构）、
   `csv/route-frugal-full.csv`、`orders/fastest-completed.json`、
   `orders/frugal-completed.json`。
8. 反例：`handoff.html?route=bogus` 加载同一检查点并跑完最快序列后点签收，
   页面显示“未知或未签发的办法”，**不产生任何回执下载**
   （`screenshots/handoff-bogus-route-refused.png`）。

`tools/integrity_check.mjs` 还用保存的检查点与完成原件重放
`verifyRouteCompletion`，两条路线的 checkpoint→completed 连续性均为 `ok`
（见 `integrity.json` 的 `workOrders`）。单元测试另覆盖：偏离签发序列（如最快单
改跑省推尾巴）、检查点提前到仅共同空拍、回执计数被改等，全部拒收。

## 5. 同一短件送三套本地夹座；两次本地速度与 1.25 判定

短件即最快路线全程 `glide: [wait, north, north, south]`，真实到口
`t=4, q=(1,−2), u=(−1,−1)`（`catcher/short-source.json`、`csv/short-track.csv`、
`png/dial-current-short-latch.png`、`screenshots/short-at-latch.png`）。

三套夹座姿态相同、同一接点 `q`，自身角速度分别为 **0、0.5 rad/拍、0 且罩住 Y**。
到口读数严格按

```
u = R(−t)v；实相对速度 = u − ω·(−q_y, q_x) = (u_x + ω q_y, u_y − ω q_x)
```

（`src/catcher.mjs` 的 `relativeVelocity`/`measure`，与基线测试锁定的数值一致）：

| 夹座 | ω | 相对 X | 相对 Y | 两向 ≤ 1.25 |
|---|---|---|---|---|
| Fixed 固定 | 0 | **−1** | **−1** | ✅ 可接（`screenshots/catcher-three-seat-matrix.png`） |
| Rotor 实转 | 0.5 | **−2** | **−1.5** | ❌ 不可接（两分量都超 1.25） |
| Covered 罩覆 | 0（Y 罩） | **−1** | **null（待补）** | ⏳ 不可判定，禁止填/签 |

矩阵由页面 **实读三夹座矩阵** 按钮对当前真实日志逐座逐轴调用同一 `measure` 渲染；
关键读数另由 **Read velocity** 真实按钮逐一读出并由 Playwright 抓取文本入
`EVIDENCE.json` 与 `catcher/three-seat-authoritative.json`。

### X 先真读 → 单独存原单 → 另一 390px 页实读 Y → 判定签收（Fixed）

1. 普通页选 `Fixed · ω=0`、轴 `X`，点 **Read velocity**，真实读到
   `Relative X: -1 (q=(1, -2), u=(-1, -1), ω=0)`
   （`screenshots/catcher-fixed-x-read.png`）；
2. 点 **保存 X 首读原单**，下载自包含原单
   `catcher/reading-x-fixed-short.json`：内嵌完整源轨原件 `source`（mark `483296db`）、
   实夹座规格、首读 `{axis:0,value:-1,q,u,omega}` 与原单标记；
3. 打开 390px `catcher.html`，真实文件输入加载该原单：页面重放源轨并校验绑定，
   显示“首读原单校验通过：固定夹座（ω=0）；源轨标记 483296db；首读 X=-1”；
4. 轴选 Y，点 **Read velocity（实读）** 得
   `Relative Y: -1 (q=(1, -2), u=(-1, -1), ω=0)`；
5. 点 **判定（两向 ≤ 1.25）**：
   `X=-1，Y=-1｜|X|=1，|Y|=1｜限 1.25｜两向绝对值 1、1 均 ≤ 1.25，可以接收。`
   签收按钮解禁（`screenshots/catcher-handoff-fixed-accepted-390.png`）；
6. 点 **签收并导出回执** 得 `catcher/signoff-fixed-short.json`
   （`verdict=accept`，`reads.x=-1 / reads.y=-1`，带回执标记；
   `screenshots/catcher-handoff-fixed-signed-390.png`）。
   把该回执再次加载进 catcher 页，显示“已签回执校验通过”
   （`screenshots/catcher-receipt-reload.png`，`verifyReadingReceipt` 通过）。

### 罩读未知保持待补

对 Covered 夹座：真实 X 读得 −1 并保存 `catcher/reading-x-covered-short.json`；
在 390px 页加载后实读 Y，仪器返回 `Covered · pending（罩读未知，保持待补）`，
判定框为黄色“Y 向被罩：罩读未知，保持待补，不能填或签。”，**签收按钮保持禁用**
（`screenshots/catcher-covered-pending-390.png` 与普通页
`screenshots/catcher-covered-pending-index.png`）。

### 实转夹上同出口的省推件：同一位置不得得到同一结果

把第 4 节产出的省推件完成原件 `orders/frugal-completed.json` 通过普通页
**Open motion** 真实加载（tick 5，确认为 Glide 省推轨迹），在 **Rotor · ω=0.5**
上真实读数：到口仍是 `q=(1,−2)`，但 `u=(1,0)`，故

```
X = 1 + 0.5·(−2) = 0      （短件为 −2）
Y = 0 − 0.5·( 1) = −0.5   （短件为 −1.5）
```

页面实读文本与截图 `screenshots/catcher-rotor-frugal-same-q.png` 留存；
单元测试 `test/reading.test.mjs` 锁定 `[0,-0.5] ≠ [-2,-1.5]`。

## 6. 首读绑定与三类篡改一律拒收

`src/reading.mjs` 的校验不以自标记为唯一信任：它总是 `restore(source)` 重放源轨、
按记录的实夹座规格重算两轴与 `q/u/ω`，再与已开出的首读逐分量比较。
`tools/integrity_check.mjs` 生成三个**语义篡改**文件（并都重算自标记，
以证明“重算标记也不能授权”），浏览器逐一加载到真实 390px catcher 页：

| 篡改 case | 手法 | 校验/UI 结果 | 截图 |
|---|---|---|---|
| `catcher/fraud/seat-swap.json` | 首读仍为 Fixed 的 X=−1，夹座改挂 Rotor(ω=0.5) | 拒：重算实读 X=−2；角速度不符（换座沿用首读） | `screenshots/fraud-seat-swap.png` |
| `catcher/fraud/component-edit.json` | 把首读 X 改成 −0.25（仍在阈值内）并重封标记 | 拒：源轨重算 X=−1（改一分量） | `screenshots/fraud-component-edit.png` |
| `catcher/fraud/covered-supplement.json` | 给罩 Y 夹座补一个数值 Y=−1 | 拒：罩住的 Y 不得用补读顶替 | `screenshots/fraud-covered-supplement.png` |

三个页面均出现红色“原单校验拒绝”原因、Read/判定/签收控件全部锁定；
`integrity.json` 中 `fraud` 三项 `ok=true`（表示“成功拒绝”这一预期成立），
浏览器断言 6 项（拒绝文案 + 控件锁定）全过。另有单元测试覆盖第二读换座
（`evaluateSecondRead` 拒绝 `liveRead.site !== order.seat.id`）与伪造 completed 回执。

## 7. 测试与复现

```bash
# 全部 57 个 node:test（原 30 + 新增 plan 14 / reading 11 / pages 4 及补充）
npm test

# 重新生成求解/夹座权威 JSON（写入 evidence/）
node tools/plan_dump.mjs evidence

# 完整性校验 + 生成 fraud 样本（需先跑完浏览器流程产出 genuine 文件）
node tools/integrity_check.mjs evidence

# 浏览器端到端实证（脚本会自行启动/复用 8123 静态服务，驱动捆绑 Chromium）
LD_LIBRARY_PATH=/home/node/.local/avahi-libs/extract/usr/lib/x86_64-linux-gnu:\
/opt/pointwise-env/libs/usr/lib/x86_64-linux-gnu:\
/opt/pointwise-env/libs/lib/x86_64-linux-gnu \
  /usr/bin/python3 -I tools/evidence_run.py
```

环境备注：本机 Playwright 位于 `/opt/pointwise-env/site-packages`，Chromium 位于
`/opt/pointwise-env/browsers/chromium-1255/chrome-linux64/chrome`；
Chrome 缺的 `libavahi-common/client.so.3` 已解包到
`/home/node/.local/avahi-libs/extract/usr/lib/x86_64-linux-gnu`，
中文截图字体 WenQuanYi Micro Hei 已装入 `/home/node/.local/share/fonts`。
脚本内已把 Playwright 路径与上述 `LD_LIBRARY_PATH` 写入进程环境。

本次最终运行：**64/64 浏览器断言通过、0 page error、`integrity.json allOk=true`、
`npm test` 57/57**。

## 8. 证据目录索引

- `png/`：Glide/Slip 原旧图（同字节）、两卡第一拍当前盘面、短件到盘盘面。
- `csv/`：两卡第一拍、两条路线检查点与全程、短件（=最快全程）逐拍世界推量/位置/速度/盘量。
- `orders/`：求解结果（普通/收紧）、工单原首（模块 + 页面按钮两份）、
  两路线检查点原件、完成原件、两份签收回执、第一拍对照。
- `catcher/`：短件源轨、三套夹座权威矩阵、Fixed/Covered X 首读原单、
  Fixed 签收回执、`fraud/` 三个篡改样本与 `integrity-results.json`。
- `screenshots/`：24 张关键界面截图（普通页求解/收紧/恢复、两路线主页检查点、
  390 交接完成与签收、无效路线拒收、夹座矩阵/实读/390 判定/待补/回执重载、
  三类篡改拒收、两卡第一拍）。
- `EVIDENCE.json`：64 项断言与全部抓取数值；`manifest.json`：全部 61 个产物（含本报告）的字节数与 SHA-256；
  `integrity.json`：真件校验与欺诈拒收总表；`logs/`：node 工具输出与 HTTP 服务日志。

## 9. 代码落点

| 需求 | 实现 |
|---|---|
| 物理/落账不变量 | `src/dial.mjs`（未改）、`src/journal.mjs`（未改） |
| 穷尽求解、Pareto、档位诊断 | `src/plan.mjs` |
| 续跑校验与工单签收回执 | `src/handoff-record.mjs`、`src/handoff-ui.mjs`、`handoff.html` |
| 三夹座规格与相对速度公式/阈值判定 | `src/catcher.mjs` |
| X 首读原单、Y 二读、判定、回执、反篡改 | `src/reading.mjs`、`src/catcher-page.mjs`、`catcher.html` |
| 普通页工单面板（求解/开续/实跑前缀/原首导出/档位门禁） | `src/panel-orders.mjs`、`src/ui.mjs`、`index.html`、`style.css` |
| 回归与新逻辑测试 | `test/core.test.mjs`（30，原样）、`test/plan.test.mjs`、`test/reading.test.mjs`、`test/pages.test.mjs` |
| 真实浏览器实证 | `tools/evidence_run.py`、`tools/plan_dump.mjs`、`tools/integrity_check.mjs` |
