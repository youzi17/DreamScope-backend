# M6: 搜索与数据分析模块

> 版本：v2.0 | 状态：已实现 ✅

---

## 1. 模块职责

**后端 search 模块**：提供全文搜索、梦境统计聚合、日历数据查询、数据导出四大能力，为前端仪表盘和搜索页提供数据接口。

**前端**：搜索结果页、统计仪表盘页、日历视图组件、数据导出交互。

---

## 2. 关键设计决策

### 2.1 全文搜索：为什么用 pg_trgm 而非 tsvector 或 Elasticsearch

- **Elasticsearch**：项目数据量预估万级，引入独立搜索引擎运维成本过高，不值得
- **tsvector**：PostgreSQL 内置的 tsvector 全文检索依赖分词器，`simple` 分词器按空格分词，中文文本无空格分隔，"我梦见在水中飞行"会被当作一个整体 token，搜"飞行"匹配不到。安装 `zhparser`/`pg_jieba` 中文分词扩展可以解决，但增加了部署依赖
- **pg_trgm（选用）**：PostgreSQL 内置扩展，基于三字符组（trigram）的模糊匹配，天然支持中文子串搜索。`ILike '%飞行%'` + GIN trigram 索引，万级数据性能完全够用，无需额外安装分词插件
- 如果未来数据量增长到百万级，再考虑迁移到 `zhparser` + tsvector 或独立搜索引擎

### 2.2 搜索范围：为什么搜梦境 + 对话消息

用户的核心诉求是"找到之前某个梦境"，搜索入口有两种场景：
1. 按梦境标题/内容搜索 → 直接命中梦境记录
2. 按解析内容搜索 → 通过 assistant 消息中的解析文本反查梦境

两种场景都需要支持，但搜索结果统一以"梦境"为粒度返回（消息命中时返回其所属梦境）。

### 2.3 统计聚合：为什么在数据库层而非应用层

- 情绪趋势、象征频次等统计适合用 SQL 聚合函数（GROUP BY + COUNT）
- 数据库层聚合避免将大量原始数据传输到应用层
- PostgreSQL 的 `date_trunc`、`unnest`、`array_agg` 等函数天然适合这类统计

### 2.4 图表库：为什么选 Chart.js 而非 ECharts

- Chart.js 体积小（~60KB gzip），ECharts 体积大（~300KB+）
- Chart.js 自定义性强，容易适配微光梦境风的柔和视觉
- 本项目图表需求简单（折线图、柱状图、饼图），不需要 ECharts 的复杂图表能力
- Chart.js 的 Vue 封装 `vue-chartjs` 成熟稳定

### 2.5 数据导出：为什么用后端生成而非前端生成

- JSON 导出数据量可能较大（含完整对话历史），前端内存有限
- PDF 导出需要服务端渲染（排版、分页），前端 PDF 库体验差
- 后端生成文件 → 返回下载链接，用户体验更好
- 导出是低频操作，不需要实时性

### 2.6 日历视图：为什么不用第三方日历组件

- 项目设计规范要求全手写组件（Ds 前缀），不引入组件库
- 日历视图功能简单（月视图 + 日期标记），手写成本低
- 可以完全适配微光梦境风的视觉风格

---

## 3. 后端设计

### 3.1 文件地图

```
src/modules/search/
├── search.module.ts                    # 模块声明
├── controllers/
│   ├── search.controller.ts           # 全文搜索接口
│   └── dashboard.controller.ts        # 统计 + 日历 + 导出接口
├── services/
│   ├── search.service.ts              # 全文搜索（pg_trgm + GIN 索引）
│   ├── statistics.service.ts          # 统计聚合（情绪趋势、象征频次、解析次数）
│   ├── calendar.service.ts            # 日历数据查询（按月查梦境记录日期）
│   └── export.service.ts             # 数据导出（JSON / PDF）
└── dto/
    ├── search.dto.ts                  # 搜索请求/响应 DTO
    ├── statistics.dto.ts              # 统计请求/响应 DTO
    ├── calendar.dto.ts                # 日历请求/响应 DTO
    └── export.dto.ts                  # 导出请求 DTO
```

### 3.2 核心功能

#### 全文搜索

- **设计思路**：使用 `pg_trgm` 扩展 + GIN trigram 索引实现中文子串搜索。在 `dreams` 表的 `title` 和 `content` 上建 GIN trigram 索引，同时搜索 `messages` 表中 role=assistant 的消息内容。两路结果合并去重，以梦境为粒度返回。
- **搜索方式**：`ILike '%keyword%'`，pg_trgm GIN 索引会自动加速 ILike 查询（关键词长度 >= 3 字符时索引生效，中文每个字 3 字节，单字即可命中）
- **索引**：`CREATE INDEX idx_dreams_title_trgm ON dreams USING GIN (title gin_trgm_ops)`，`content` 和 `messages.content` 同理
- **排序**：`similarity()` 相似度排序 + 时间倒序兜底
- **消息反查优化**：`messages` 表冗余 `dream_id` 字段（通过 conversation 关联），避免搜索时多级 JOIN

#### 统计聚合

三个维度的统计，全部用 SQL 聚合实现：

1. **情绪趋势**：按时间粒度（周/月）统计各情绪标签出现次数
   - SQL：`unnest(emotion_tags)` + `date_trunc` + `GROUP BY`
   - 返回：`{ date, emotion, count }[]`

2. **象征频次**：从 `dreams.symbols` 数组字段统计高频象征词
   - 设计思路：Agent 首次解析完成后，将 `symbol_extract` tool 提取的象征列表回写到 `dreams.symbols text[]` 字段。统计时直接 `unnest` 展开数组聚合，避免复杂的 JSONB 嵌套查询
   - SQL：`unnest(symbols)` → `GROUP BY symbol` → `ORDER BY count DESC`
   - 返回：`{ symbol, count, lastSeenAt }[]`

3. **解析次数统计**：按时间粒度统计梦境创建数和解析对话数
   - SQL：`date_trunc` + `COUNT` on `dreams` 和 `conversations`
   - 返回：`{ date, dreamCount, interpretationCount }[]`

**缓存策略**：
- 统计数据变化频率低（用户不会每秒创建梦境），适合 Cache-Aside 模式
- 前端：`useSearchStore` 中设置 5 分钟本地缓存（`staleTime`），避免重复请求
- 后端（可选）：后续可引入 Redis 缓存统计结果，梦境创建/删除时主动失效

#### 日历数据

- **设计思路**：按月查询用户的梦境记录日期，返回"哪些天有记录"
- SQL：`SELECT DISTINCT dream_date FROM dreams WHERE user_id = ? AND dream_date BETWEEN ? AND ?`
- 返回：`{ dates: string[], dreamCountByDate: Record<string, number> }`

#### 数据导出

- **JSON 导出**：查询用户全部梦境 + 关联对话 + 消息，序列化为 JSON 文件
- **PDF 导出**：使用 `pdfkit` 或 `puppeteer` 生成 PDF（后续实现，MVP 先做 JSON）
- **流程**：后端生成文件 → 存储到临时目录 → 返回下载 URL → 定时清理过期文件

**安全性设计**：
- **文件 ID**：使用 `crypto.randomUUID()` 生成不可预测的 fileId，防止枚举攻击
- **所有权校验**：下载接口 `GET /api/export/download/:fileId` 必须验证请求者是文件的所有者（fileId 绑定 userId）
- **过期清理**：导出文件 1 小时过期，`@Cron('0 */30 * * * *')` 每 30 分钟清理过期文件
- **并发控制**：同一用户同时只能有一个导出任务，重复请求返回已有任务的 fileId

### 3.3 API 接口

| 方法 | 路径 | 说明 | 鉴权 |
|------|------|------|------|
| GET | /api/search | 全文搜索梦境 | JWT |
| GET | /api/statistics/emotions | 情绪趋势统计 | JWT |
| GET | /api/statistics/symbols | 高频象征排行 | JWT |
| GET | /api/statistics/overview | 解析次数概览 | JWT |
| GET | /api/calendar | 日历数据（按月） | JWT |
| POST | /api/export/json | 导出 JSON | JWT |
| GET | /api/export/download/:fileId | 下载导出文件 | JWT |

### 3.4 数据库变更

需要的变更：

1. **启用 pg_trgm 扩展**：`CREATE EXTENSION IF NOT EXISTS pg_trgm`（init-database 脚本中执行）

2. **dreams 表**：
   - 新增 `symbols text[]` 列 — Agent 首次解析完成后回写提取的象征列表，供统计聚合使用
   - 新增 GIN trigram 索引：`CREATE INDEX idx_dreams_title_trgm ON dreams USING GIN (title gin_trgm_ops)`
   - 新增 GIN trigram 索引：`CREATE INDEX idx_dreams_content_trgm ON dreams USING GIN (content gin_trgm_ops)`

3. **messages 表**：
   - 新增 `dream_id uuid` 冗余字段 — 避免搜索时 messages → conversations → dreams 多级 JOIN
   - 新增 GIN trigram 索引：`CREATE INDEX idx_messages_content_trgm ON messages USING GIN (content gin_trgm_ops)`

> 注意：pg_trgm GIN 索引和 `symbols` 列可通过 TypeORM Entity 的 `@Column` + `@Index` 装饰器声明，synchronize 会自动创建。pg_trgm 扩展需要在 init-database 脚本中手动启用。

### 3.5 模块依赖

```
SearchModule
    ├── imports: TypeOrmModule.forFeature([Dream, Conversation, Message])
    ├── exports: [StatisticsService, SearchService]  ← v2.0 新增，供 AgentModule 复用
    ├── 依赖：DreamModule（复用 Dream entity）
    └── 不依赖：AiModule、KnowledgeModule（纯数据查询，不调用 AI）
```

> v2.0 变更：SearchModule 新增 exports，导出 `StatisticsService` 和 `SearchService`。
> AgentModule 的统计查询 Pipeline 和梦境对比 Pipeline 复用这些服务，
> 避免在 Agent 模块中重复实现数据库查询逻辑。

---

## 4. 前端设计

### 4.1 新增文件地图

```
frontend/src/
├── views/
│   ├── Search.vue                     # 搜索结果页
│   └── Dashboard.vue                  # 统计仪表盘页（含日历视图）
├── components/
│   └── dashboard/
│       ├── EmotionTrendChart.vue      # 情绪趋势折线图（Chart.js）
│       ├── SymbolRankChart.vue        # 象征频次柱状图（Chart.js）
│       ├── OverviewCards.vue          # 概览统计卡片（梦境数、解析数、连续记录天数）
│       └── DreamCalendar.vue          # 梦境日历视图（手写，Ds 风格）
├── services/
│   └── search.ts                      # searchApi: search, statistics, calendar, export
├── stores/
│   └── search.ts                      # useSearchStore: 搜索状态 + 统计数据缓存
├── composables/
│   └── useExport.ts                   # 导出交互（loading + 下载触发）
└── types/
    └── search.ts                      # 搜索/统计/日历/导出相关类型
```

### 4.2 路由

| 路径 | 页面 | 说明 |
|------|------|------|
| `/search?q=xxx&page=1` | Search.vue | 搜索结果页，query 参数驱动（q + page + pageSize 同步到 URL） |
| `/dashboard` | Dashboard.vue | 统计仪表盘 + 日历视图 |

两个路由都在 `DefaultLayout` 下，需要 JWT 鉴权。

### 4.3 页面设计

#### 搜索结果页（Search.vue）

- **入口**：AppHeader 中的全局搜索框，输入后跳转 `/search?q=xxx`
- **布局**：搜索框（顶部）+ 结果列表（复用 DreamCard 组件）+ 空状态
- **交互**：输入防抖 300ms → 调用搜索 API → 分页加载
- **高亮**：搜索关键词在结果中高亮显示（前端标记）
- **数据来源**：`GET /api/search`

#### 统计仪表盘页（Dashboard.vue）

- **布局**：顶部概览卡片 → 情绪趋势图 → 象征排行图 → 日历视图
- **加载策略**：每个图表组件独立管理自己的 loading 状态（Skeleton 占位），四个接口并行请求，快的先渲染，慢的后渲染，避免整页等待
- **概览卡片（OverviewCards）**：总梦境数、总解析数、连续记录天数、本月记录数
- **情绪趋势图（EmotionTrendChart）**：折线图，X 轴时间，Y 轴次数，每条线一种情绪，支持周/月切换
- **象征排行图（SymbolRankChart）**：水平柱状图，Top 10 高频象征，柔桃粉渐变色
- **日历视图（DreamCalendar）**：月视图，有记录的日期标记圆点，点击日期跳转到对应梦境
- **数据来源**：`GET /api/statistics/*` + `GET /api/calendar`

### 4.4 新增组件

#### DreamCalendar（梦境日历）

- **位置**：`src/components/dashboard/DreamCalendar.vue`
- **功能**：月视图日历，标记有梦境记录的日期，点击日期可查看当日梦境
- **设计风格**：毛玻璃卡片底，有记录的日期显示柔桃粉圆点 + 呼吸灯动画
- **数据来源**：`GET /api/calendar?year=2026&month=3`

#### EmotionTrendChart（情绪趋势图）

- **位置**：`src/components/dashboard/EmotionTrendChart.vue`
- **功能**：折线图展示情绪随时间的变化趋势
- **图表库**：Chart.js + vue-chartjs
- **设计风格**：使用 EMOTION_THEME_MAP 中定义的情绪色，背景透明，网格线柔和

#### SymbolRankChart（象征排行图）

- **位置**：`src/components/dashboard/SymbolRankChart.vue`
- **功能**：水平柱状图展示 Top 10 高频象征
- **图表库**：Chart.js + vue-chartjs
- **设计风格**：柔桃粉渐变色柱状，圆角柱体

#### OverviewCards（概览卡片）

- **位置**：`src/components/dashboard/OverviewCards.vue`
- **功能**：4 个统计卡片（总梦境数、总解析数、连续记录天数、本月记录数）
- **设计风格**：DsCard glass 变体，数字使用大字号 + 柔桃粉色

### 4.5 侧边栏更新

AppSidebar 新增两个导航项：
- 🔍 搜索 → `/search`
- 📊 统计 → `/dashboard`

### 4.6 数据导出交互

- Dashboard 页面右上角"导出数据"按钮
- 点击后弹出 DsModal 选择导出格式（JSON / PDF）
- 调用 `POST /api/export/json` → 返回 fileId → 自动触发 `GET /api/export/download/:fileId` 下载
- 使用 `useExport` composable 封装 loading 状态和下载逻辑

---

## 5. 数据流

### 全文搜索

```
用户在 AppHeader 输入关键词
    → 跳转 /search?q=xxx&page=1
    → Search.vue onMounted / watch(route.query)
    → searchApi.search({ keyword, page, pageSize })
    → GET /api/search?keyword=xxx&page=1&pageSize=10
    → SearchService.search()
        → 并行查询（pg_trgm ILike + GIN 索引加速）：
            dreams: WHERE title ILike '%keyword%' OR content ILike '%keyword%'
            messages: WHERE role='assistant' AND content ILike '%keyword%'
        → 消息命中时通过冗余 dream_id 直接关联梦境（无需多级 JOIN）
        → 合并去重（以 dreamId 为粒度）
        → similarity() 排序 + 分页
    → 返回 { items: Dream[], total, page, pageSize }
    → 前端渲染 DreamCard 列表，关键词高亮
```

### 统计仪表盘

```
用户进入 /dashboard
    → Dashboard.vue onMounted
    → 并行请求：
        statisticsApi.getEmotions({ period: 'month', months: 6 })
        statisticsApi.getSymbols({ limit: 10 })
        statisticsApi.getOverview()
        calendarApi.getMonth({ year: 2026, month: 3 })
    → 各组件接收数据渲染 Chart.js 图表
```

### 数据导出

```
用户点击"导出数据" → 选择 JSON
    → exportApi.requestExport({ format: 'json' })
    → POST /api/export/json
    → ExportService.exportJson(userId)
        → 查询全部梦境 + 对话 + 消息
        → 序列化为 JSON 文件
        → 存储到临时目录，生成 fileId
    → 返回 { fileId, expiresAt }
    → 前端自动触发下载：window.open(`/api/export/download/${fileId}`)
```

---

## 6. 面试考点

**后端（重点）**：
- **pg_trgm 中文搜索**：为什么不用 tsvector？`simple` 分词器按空格分词，中文无空格导致整句成为一个 token，搜不到子串。`pg_trgm` 基于三字符组（trigram）匹配，天然支持中文子串搜索，`ILike` + GIN trigram 索引在万级数据下性能足够。
- **聚合查询优化**：`unnest(array)` 展开数组 + `GROUP BY` 聚合，避免应用层循环。`date_trunc('month', created_at)` 按时间粒度分组。
- **象征频次统计**：为什么用 `dreams.symbols text[]` 而非从 JSONB 提取？Agent tool 返回的 JSONB 结构不稳定，直接 `jsonb_array_elements` 查询脆弱。回写到独立数组字段后，`unnest + GROUP BY` 简单可靠。
- **文件导出安全**：`crypto.randomUUID()` 防枚举 + userId 所有权校验 + 1 小时过期清理 + 单用户并发控制。

**前端（重点）**：
- **Chart.js 自定义**：如何适配设计系统的色彩和字体？通过 Chart.js 的 `defaults` 全局配置 + 每个图表的 `options` 局部配置。
- **搜索防抖**：为什么用 300ms？太短会频繁请求，太长用户感觉卡顿，300ms 是输入体验的平衡点。
- **日历组件手写**：为什么不用第三方？项目规范要求全手写 Ds 组件，日历功能简单（月视图 + 日期标记），手写成本低且完全适配设计风格。
