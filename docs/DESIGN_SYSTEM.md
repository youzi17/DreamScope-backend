# DreamScope 设计系统

> 风格基调：Misty Dreamscape 2.0
> 技术栈：Vue 3 + Tailwind CSS v4 + 全手写组件
> 设计目标：保留朦胧、安静、陪伴感，但去掉“泛白、发虚、没有重点”的寡淡问题
> 最后更新：2026-03-25

---

## 1. 设计定位

DreamScope 不是传统工具型后台，也不是高饱和情绪产品。
它应该像一段可以停留的夜间空间:

- 第一感受是安静，不是空。
- 第一层视觉是朦胧，不是模糊。
- 第一层交互是温柔，不是没反馈。
- 第一层信息是陪伴，不是说教。

### 1.1 核心关键词

`月光` `雾感` `呼吸感` `低压陪伴` `柔和层次` `梦境叙事`

### 1.2 本次升级的核心修正

旧版问题：

- 颜色过于平均，缺少视觉锚点。
- 大量白卡 + 玻璃态，导致页面“轻但虚”。
- 组件只有“圆润”，没有明确的层级与角色差异。
- 动效方向正确，但容易堆得太满。

新版原则：

- 用更清晰的主色和强调色建立记忆点。
- 毛玻璃只用于“浮层与氛围层”，不再泛滥到所有卡片。
- 卡片、标签、结果面板、输入区要有不同表面语言。
- 用更稳定的结构和状态定义，保证实现后不跑偏。

---

## 2. 视觉原则

### 2.1 氛围不是低对比，而是低攻击性

界面不能靠“全部发灰”制造温柔感。DreamScope 要保留柔和，但必须有：

- 清晰的主标题对比
- 可辨识的主 CTA
- 明确的内容层级
- 在关键区域出现可感知的高光或暖色引导

### 2.2 一页一个主情绪，不做平均用力

每个页面只允许一个主视觉焦点：

- 首页：梦境输入区
- 梦境列表：时间线与情绪标签
- 解析页：结果摘要卡与关键洞察
- 对话页：最近一轮 AI 回复

### 2.3 朦胧要靠层，而不是靠糊

“朦胧”由三层组成：

1. 大面积柔和背景渐变
2. 半透明高光与浅阴影
3. 局部偏暖的强调点

不要用：

- 过重的 `backdrop-blur`
- 低于可读阈值的浅灰文字
- 所有区域同一透明度的玻璃卡

---

## 3. 品牌气质与页面语气

### 3.1 品牌人格

- 像一个会倾听的夜间记录伙伴
- 有温度，但不装可爱
- 细腻，但不软弱
- 神秘感来自氛围和留白，不来自奇怪装饰

### 3.2 文案语气

- 优先使用陪伴式表达，不使用命令式口吻
- 减少技术感词汇，增加感知型表达
- 错误提示保持冷静克制，不制造焦虑

推荐：

- `今晚记得什么，就从这里开始。`
- `先写下一点片段也可以。`
- `这段梦境里，反复出现的是“追赶”和“迟到”。`

避免：

- `立即提交`
- `执行解析`
- `分析成功`

---

## 4. 色彩系统

### 4.1 设计策略

旧版的 `雾白 + 雾蓝灰 + 柔桃粉` 方向保留，但升级为四层配色：

- 雾白：做背景与留白
- 月光蓝：做品牌识别和主结构
- 桃雾暖色：做行动与情绪高光
- 丁香雾紫：做神秘感辅助，而非主色

这样仍然朦胧，但不会发散。

### 4.2 核心色板

| 角色 | Token | Hex | 用途 |
|------|------|------|------|
| 页面底色 | `bg-canvas` | `#F5F4F8` | 全局背景 |
| 分区底色 | `bg-surface-soft` | `#EEEAF2` | 大块分区、列表容器 |
| 内容卡底色 | `bg-surface` | `#FFFFFF` | 常规内容卡 |
| 浮层底色 | `bg-surface-float` | `rgba(255,255,255,0.72)` | Header、弹窗、悬浮面板 |
| 品牌主色 | `brand-moon` | `#6C7FA6` | 导航、选中态、主视觉线索 |
| 主色悬停 | `brand-moon-hover` | `#5E7096` | hover / active |
| 次级暖色 | `accent-peach` | `#D9A98F` | CTA、重点提醒、进度高光 |
| 暖色悬停 | `accent-peach-hover` | `#C89277` | CTA hover |
| 神秘辅助 | `accent-lilac` | `#B7AEDB` | 结果页点缀、标签辅助 |
| 晨雾高光 | `accent-glow` | `#F4E6DE` | 局部光晕、渐变尾色 |
| 主文字 | `text-strong` | `#243042` | 标题、主要内容 |
| 次文字 | `text-soft` | `#526072` | 说明、正文 |
| 弱文字 | `text-muted` | `#7E8897` | 占位、说明、时间戳 |
| 描边 | `border-soft` | `#D9DEE7` | 默认边框 |
| 焦点描边 | `border-focus` | `#8DA2C8` | focus visible |

### 4.3 背景渐变建议

全局背景不要纯平铺，推荐使用：

```css
background:
  radial-gradient(circle at 15% 20%, rgba(217, 169, 143, 0.18), transparent 28%),
  radial-gradient(circle at 85% 12%, rgba(183, 174, 219, 0.16), transparent 24%),
  linear-gradient(180deg, #f7f5f9 0%, #f2f0f5 48%, #eceaf1 100%);
```

### 4.4 语义色

语义色不应跳出整体风格，统一做柔化处理。

| 语义 | 文字 | 背景 | 用途 |
|------|------|------|------|
| 成功 | `#3F7B63` | `#E6F4EC` | 保存成功、完成态 |
| 警告 | `#9B6B2E` | `#FBF0DF` | 限制提醒、注意项 |
| 错误 | `#B65B63` | `#F9E8EA` | 表单校验、失败提示 |
| 信息 | `#4D6E98` | `#E7EEF8` | 中性提示、说明 |

### 4.5 梦境情绪色

情绪色用于辅助理解，不要做大面积纯色块。

| 情绪 | Token | Hex |
|------|------|------|
| 平静 | `emotion-calm` | `#8CBFD9` |
| 喜悦 | `emotion-joy` | `#E8BF72` |
| 焦虑 | `emotion-anxiety` | `#D6969D` |
| 神秘 | `emotion-mystery` | `#9E93CC` |
| 悲伤 | `emotion-sadness` | `#7CA5C9` |
| 浪漫 | `emotion-romance` | `#D99AB6` |

---

## 5. 字体系统

### 5.1 字体策略

旧版 `Inter` 太中性，适合工具，但不够有记忆点。
新方案使用更柔和、更有呼吸感的双无衬线组合：

```css
font-family-heading: 'Varela Round', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif;
font-family-body: 'Nunito Sans', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif;
font-family-mono: 'JetBrains Mono', 'SFMono-Regular', monospace;
```

说明：

- 标题用 `Varela Round`，更圆润、更有陪伴感
- 正文用 `Nunito Sans`，阅读感比 Inter 更柔和
- 中文统一回退 `Noto Sans SC`
- 数字、时间、统计数据可用 `JetBrains Mono`

### 5.2 字号与字重

| 用途 | 类名建议 | 大小 | 字重 | 说明 |
|------|------|------|------|------|
| Hero 标题 | `text-4xl md:text-5xl` | 36-48px | 700 | 首页或解析页核心标题 |
| 页面标题 | `text-3xl` | 30px | 700 | 一级页面标题 |
| 区域标题 | `text-2xl` | 24px | 600 | 分区标题 |
| 卡片标题 | `text-xl` | 20px | 600 | 常规卡片 |
| 副标题 | `text-lg` | 18px | 500 | 辅助标题 |
| 正文 | `text-base` | 16px | 400-500 | 默认正文 |
| 辅助文字 | `text-sm` | 14px | 400-500 | 说明、备注 |
| 微文案 | `text-xs` | 12px | 500 | 标签、状态、时间 |

### 5.3 行高与字距

- 标题：`1.2 - 1.3`
- 正文：`1.65`
- 标签：`1.35`
- 中文正文不做过大字距
- 英文全大写仅用于极小辅助标签

---

## 6. 圆角、阴影与材质

### 6.1 圆角策略

不是所有地方都越圆越好。DreamScope 的圆角要体现“软硬层次”。

| Token | 值 | 用途 |
|------|------|------|
| `radius-xs` | 8px | 标签、小徽章 |
| `radius-sm` | 12px | 输入框、小按钮 |
| `radius-md` | 16px | 内容卡、列表项 |
| `radius-lg` | 22px | 浮层卡、弹窗 |
| `radius-xl` | 28px | Hero 输入区、重点模块 |
| `radius-full` | 9999px | 胶囊按钮、标签 |

### 6.2 阴影系统

旧版只有“软”，新版要加入可区分的层级。

| Token | 值 | 用途 |
|------|------|------|
| `shadow-soft-1` | `0 10px 30px rgba(101, 115, 144, 0.08)` | 普通卡片 |
| `shadow-soft-2` | `0 18px 40px rgba(93, 105, 132, 0.12)` | 悬浮卡、悬停态 |
| `shadow-soft-3` | `0 24px 60px rgba(84, 94, 118, 0.16)` | 弹窗、重点结果卡 |
| `shadow-glow-peach` | `0 10px 28px rgba(217, 169, 143, 0.28)` | CTA、暖色高光 |
| `shadow-glow-moon` | `0 16px 36px rgba(108, 127, 166, 0.22)` | 主视觉、选中结构 |

### 6.3 材质规则

只保留三种材质：

1. `Solid Surface`
   常规信息卡，最稳定，最常用
2. `Soft Glass`
   Header、Modal、浮层筛选器
3. `Tinted Surface`
   情绪卡、结果摘要、重点容器

禁止：

- 所有卡片都用毛玻璃
- 所有区域都带大阴影
- 透明度低到影响可读性

---

## 7. 布局与页面骨架

### 7.1 桌面端结构

```text
┌──────────────────────────────────────────────┐
│ Floating Header 64px                        │
├──────────────┬───────────────────────────────┤
│ Sidebar 272  │ Main Content                 │
│              │ max-width: 880px             │
│              │ gap: 24-32px                 │
└──────────────┴───────────────────────────────┘
```

### 7.2 页面宽度

- 主内容列：`max-width: 880px`
- 解析内容列：`max-width: 920px`
- 长文本阅读列：`max-width: 760px`
- 不要把主内容无限拉宽到整屏

### 7.3 间距系统

- 页面左右内边距：24px，桌面大屏可到 32px
- 区域间距：32px
- 模块间距：24px
- 卡片内边距：20px 或 24px
- 小元素间距：8px / 12px / 16px

### 7.4 移动端规则

- Header 改为 56px
- Sidebar 改为抽屉
- 主要输入区与 CTA 固定在首屏可见区域
- 一列布局，卡片圆角收紧到 16px-20px

---

## 8. 动效规范

### 8.1 动效总原则

DreamScope 可以有氛围动效，但不能让用户觉得页面在飘。

只允许三类动效：

- 状态反馈动效
- 页面进入与切换动效
- 极轻量背景氛围动效

### 8.2 时长与缓动

| Token | 值 | 用途 |
|------|------|------|
| `duration-fast` | 160ms | hover / focus |
| `duration-base` | 220ms | 卡片、按钮、输入框 |
| `duration-panel` | 280ms | 抽屉、弹窗、折叠区 |
| `duration-page` | 360ms | 页面过渡 |

推荐缓动：

- 进入：`ease-out`
- 退出：`ease-in`
- 常规：`cubic-bezier(0.22, 1, 0.36, 1)`

### 8.3 动效清单

| 动效 | 保留 | 说明 |
|------|------|------|
| 页面淡入上浮 | 是 | 首屏和路由切换 |
| 列表交错进入 | 是 | 仅首次加载 |
| 按钮轻微提起 | 是 | `translateY(-1px)` 即可 |
| 情绪标签呼吸灯 | 限制使用 | 仅当前活跃标签 |
| 背景氛围流动 | 限制使用 | 透明度很低，周期 12-18s |
| 长时间粒子漂浮 | 否 | 容易廉价且干扰 |
| 大幅缩放 hover | 否 | 会破坏安静感 |

### 8.4 无障碍要求

- 必须支持 `prefers-reduced-motion`
- 连续动效只用于背景层，且可关闭
- 关键状态变化不能只靠动画表达

---

## 9. 组件设计调整

### 9.1 组件总原则

组件不再只追求“统一圆角白卡”，而是强调“角色差异”。

### 9.2 DsButton

#### 视觉定位

- 主按钮：暖色胶囊，负责鼓励行动
- 次按钮：浅色描边，负责安静辅助
- 幽灵按钮：文字型，用于低优先级动作

#### 规范

| 类型 | 建议样式 |
|------|------|
| Primary | `bg-accent-peach text-white shadow-glow-peach rounded-full h-11 px-5` |
| Secondary | `bg-white/72 text-text-strong border border-border-soft rounded-full h-11 px-5` |
| Ghost | `bg-transparent text-brand-moon rounded-full h-10 px-4` |

状态要求：

- hover 只做轻微提亮和上浮，不做大幅缩放
- active 使用更深暖色并取消上浮
- disabled 使用低饱和背景 + 明确禁用指针
- loading 要保留宽度，避免按钮跳动

不要：

- 纯冷色作为主 CTA
- 四方按钮
- 过亮发光

### 9.3 DsInput / DreamInput

#### 设计方向

输入区是 DreamScope 的主舞台，必须比普通表单更有“可倾诉感”。

规范：

- 默认高度 48px，重要输入 56px
- 必须有可见 `label`
- 占位符只能补充语气，不能替代标签
- 输入容器建议用浅色实体面 + 内发光 focus

推荐样式：

```html
label + field shell + hint
rounded-2xl border border-border-soft bg-white/86
focus:border-border-focus focus:shadow-glow-moon
```

`DreamInput` 专属调整：

- 使用 `radius-xl`
- 上方有一句陪伴式引导文案
- 文本区支持 6-10 行自然扩展
- 右下角附轻量字数反馈，不做硬性红字警告

### 9.4 DsCard

卡片分四类，不再混用。

| 类型 | 用途 | 样式重点 |
|------|------|------|
| `Content Card` | 常规内容 | 白色实体 + `shadow-soft-1` |
| `Floating Card` | Header 下拉、悬浮面板 | 毛玻璃 + `shadow-soft-2` |
| `Emotion Card` | 梦境情绪/标签聚合 | 染色底 + 左侧柔和高光 |
| `Insight Card` | 解析结果摘要 | 更高对比标题 + 局部暖色/紫色点缀 |

要求：

- 卡片 hover 只对可点击卡生效
- 不可点击卡不要做悬浮反馈
- 卡片内部信息密度不能平均铺满，要有主次

### 9.5 DsTag / EmotionTag

标签不应只是彩色圆角块。

建议：

- 使用低饱和背景 + 深一点的文字
- 可选左侧 6px 情绪点
- 当前选中态增加内阴影或外发光

避免：

- 高纯度纯色 pill
- 多个标签同时闪烁

### 9.6 DsModal

弹窗要像夜间浮层，不像后台系统确认框。

规范：

- 背景遮罩使用浅蓝灰雾层，不用纯黑透明遮罩
- Modal 本体用 `Soft Glass` + 较强阴影
- 桌面居中，移动端优先 bottom sheet
- 标题区、正文区、操作区之间要有明确节奏

### 9.7 AppHeader

旧版 Header 只有固定毛玻璃，不够有存在感。

调整：

- 高度 64px
- 使用浅玻璃底 + 1px 下边框
- 左侧可有轻量品牌光晕点缀
- 滚动后增加背景不透明度，不增加厚重阴影

### 9.8 AppSidebar

Sidebar 不应是一整块发灰区域。

调整：

- 背景使用 `brand-moon` 的低饱和染色面
- 选中项使用“月光蓝 + 暖色细线”双层反馈
- 图标统一用 SVG，尺寸固定 18-20px
- 分组标题使用小写感、轻字重，不要太硬

### 9.9 DreamCard

梦境记录卡要有“片段感”，不是普通列表卡。

结构建议：

1. 顶部：日期、时间、梦境标题
2. 中部：2-3 行摘要
3. 底部：情绪标签 + 强度 + 操作入口

视觉细节：

- 左侧可有一条极淡时间线或情绪色边
- 摘要区行高拉开
- hover 时仅增强阴影与边框，不要整卡弹起明显

### 9.10 AnalysisResult

解析结果不能只是大段 Markdown。

建议拆成四段：

1. `Summary Capsule`
   一句话结论，做成重点摘要卡
2. `Symbol Blocks`
   拆出反复出现的意象
3. `Emotion Arc`
   表达情绪变化或强度
4. `Reflection Prompt`
   给用户一个温和的追问

视觉要求：

- 标题与正文拉开对比
- 局部使用 `accent-lilac` 和 `accent-peach` 做节奏点
- 引用块或高亮块采用浅染色底，不要用重边框

### 9.11 ChatBubble

聊天气泡要体现角色差异，但不要像 IM 工具。

规范：

- AI 气泡：偏白紫雾感底，边缘柔和
- 用户气泡：偏暖米桃底，识别更直接
- 两者宽度都不要过满，保留呼吸感
- 每轮回复上方可保留小标题，如 `今晚的回声`

---

## 10. 页面级建议

### 10.1 首页 / 输入页

- 首屏只保留一个主任务：记录梦境
- DreamInput 作为绝对视觉中心
- 辅助卡片不超过 2 个
- 背景可以稍有光晕，但不能抢过输入框

### 10.2 梦境列表页

- 采用卡片流 + 时间感弱时间线
- 当前筛选状态需要明显显示
- 空状态应像邀请，不像报错

### 10.3 解析页

- 先摘要，后展开解释
- 避免首屏就是大段文字
- 用结果卡 + 结构块代替纯 Markdown 洪流

### 10.4 设置页

- 收敛视觉效果
- 以稳定性、易扫描、易修改为优先
- 只保留少量品牌色点缀

---

## 11. Tailwind 实现建议

### 11.1 推荐语义类映射

```css
--color-canvas: #F5F4F8;
--color-surface-soft: #EEEAF2;
--color-surface: #FFFFFF;
--color-brand-moon: #6C7FA6;
--color-accent-peach: #D9A98F;
--color-accent-lilac: #B7AEDB;
--color-text-strong: #243042;
--color-text-soft: #526072;
--color-text-muted: #7E8897;
--color-border-soft: #D9DEE7;
--color-border-focus: #8DA2C8;
```

### 11.2 常用组合模式

```html
<!-- 内容卡 -->
<div class="rounded-[16px] bg-white p-5 shadow-[0_10px_30px_rgba(101,115,144,0.08)]">
  ...
</div>

<!-- 浮层卡 -->
<div class="rounded-[22px] border border-white/45 bg-white/72 p-5 backdrop-blur-xl shadow-[0_18px_40px_rgba(93,105,132,0.12)]">
  ...
</div>

<!-- 主按钮 -->
<button class="h-11 rounded-full bg-[var(--color-accent-peach)] px-5 text-white transition duration-200 ease-out hover:-translate-y-px hover:brightness-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)]">
  开始解析
</button>

<!-- 梦境输入 -->
<textarea class="min-h-40 w-full rounded-[28px] border border-[var(--color-border-soft)] bg-white/86 px-5 py-4 text-[var(--color-text-strong)] shadow-[0_10px_30px_rgba(101,115,144,0.08)] outline-none transition duration-200 focus:border-[var(--color-border-focus)] focus:shadow-[0_16px_36px_rgba(108,127,166,0.22)]"></textarea>
```

### 11.3 可访问性底线

- 正文对比度不低于 `4.5:1`
- 所有交互元素可键盘聚焦
- 可点击区域不小于 `44x44px`
- 表单必须有 label
- 动效遵守 `prefers-reduced-motion`

---

## 12. 禁止事项

以下设计会直接破坏 DreamScope 的气质：

- 纯白背景 + 大面积浅灰字
- 所有卡片统一玻璃化
- 主色、强调色、情绪色同时重度出现
- 按钮大量使用高饱和紫色或荧光色
- 组件 hover 使用明显缩放或弹跳
- 解析结果整屏堆 Markdown
- 用 emoji 当 UI 图标

---

## 13. 交付检查清单

### 视觉

- [ ] 页面是否有唯一主焦点，而不是平均用力
- [ ] 颜色是否保留朦胧感但不失层级
- [ ] 是否减少了“全是白卡”的无差别视觉

### 组件

- [ ] Button / Input / Card / Tag 是否有明确角色差异
- [ ] DreamInput 是否足够像页面主舞台
- [ ] AnalysisResult 是否已结构化展示

### 交互

- [ ] hover / focus / active / disabled 是否齐全
- [ ] 动效是否克制且不漂浮
- [ ] `prefers-reduced-motion` 是否考虑

### 可读性

- [ ] 文本对比度是否达标
- [ ] 大段内容是否拆分成块
- [ ] 表单标签和错误提示是否明确

---

## 14. 一句话总结

DreamScope 的升级方向不是“更梦幻”，而是“让梦感有结构，让温柔有重点，让组件真正长出性格”。
