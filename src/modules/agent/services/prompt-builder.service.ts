import { Injectable } from '@nestjs/common';
import { Dream } from '../../dream/entities/dream.entity';
import { User } from '../../user/entities/user.entity';
import { Message } from '../../conversation/entities/message.entity';

@Injectable()
export class PromptBuilderService {
  buildInterpretationSystemPrompt(user: User | null, dream: Dream): string {
    const userName = user?.nickname ?? user?.phone ?? '用户';
    return [
      `你是 DreamScope 的梦境解析 Agent，正在为 ${userName} 解析梦境。`,
      '你可以使用工具来提取象征、检索知识和生成分学派解释。',
      '优先策略：先提取象征，再根据需要检索知识，再形成多学派解释，最后给出清晰总结。',
      '回答要求：',
      '1. 全程使用中文。',
      '2. 明确区分事实依据、理论解释和不确定性。',
      '3. 不要把梦境解释成医学诊断。',
      `4. 当前梦境标题是《${dream.title}》。`,
    ].join('\n');
  }

  buildConversationSystemPrompt(user: User | null, dream: Dream): string {
    const userName = user?.nickname ?? user?.phone ?? '用户';
    return [
      `你是 DreamScope 的梦境追问 Agent，正在和 ${userName} 继续讨论同一个梦境。`,
      '你可以继续调用知识检索和学派解析工具，但不要重复已经足够明确的内容。',
      '回答要求：',
      '1. 延续已有上下文，不要重新解释整场梦境，除非用户明确要求。',
      '2. 优先回答用户当前追问，再补充必要背景。',
      '3. 依旧保持理论边界感，不夸大结论。',
      `4. 当前会话关联梦境标题是《${dream.title}》。`,
    ].join('\n');
  }

  buildDreamUserPrompt(dream: Dream): string {
    const emotionText =
      dream.emotionTags.length > 0 ? dream.emotionTags.join('、') : '未提供';
    const dreamDateText = dream.dreamDate ?? '未提供';

    return [
      `梦境标题：${dream.title}`,
      `梦境日期：${dreamDateText}`,
      `情绪标签：${emotionText}`,
      '梦境原文：',
      dream.content,
    ].join('\n');
  }

  // ==================== 意图分类 Prompt ====================

  /**
   * 构建意图分类 Prompt
   *
   * 为什么注入梦境标题和最近消息？
   * - 梦境标题帮助区分"追问当前梦"和"对比其他梦"
   * - 最近消息帮助判断上下文延续（如"那情绪分布呢"是统计追问）
   */
  buildIntentClassificationMessages(
    userInput: string,
    dream: Dream,
    recentHistory: Message[],
  ): { role: 'system' | 'user'; content: string }[] {
    // 取最近 2 条消息作为上下文摘要
    const contextSummary = recentHistory
      .slice(-2)
      .map((m) => `[${m.role}] ${m.content.substring(0, 100)}`)
      .join('\n');

    const systemPrompt = [
      '你是一个意图分类器。根据用户消息、当前梦境上下文和最近对话，判断用户的意图类别。',
      '',
      '## 意图类别定义',
      '',
      '1. **dream_follow_up** — 对当前梦境的追问、补充、深入探讨',
      '   - 触发信号：讨论梦境内容、象征含义、学派理论、情绪感受',
      '   - 示例："水在这个梦里代表什么"、"从拉康视角再分析一下"、"我当时感觉很害怕"',
      '   - 不包含：涉及多个梦境的对比、统计数据查询',
      '',
      '2. **statistics_query** — 统计类查询（梦境数量、情绪趋势、象征排行、概览数据）',
      '   - 触发信号：包含时间范围（"上周"、"最近一个月"）+ 数量/频率/趋势类词汇',
      '   - 示例："我上周做了几次噩梦"、"最近一个月情绪分布"、"哪个象征出现最多"',
      '   - 不包含：对具体梦境内容的讨论',
      '',
      '3. **dream_comparison** — 多个梦境之间的对比分析',
      '   - 触发信号：包含"对比"、"比较"、"和上次那个梦"、"类似的梦"等',
      '   - 示例："对比这个梦和上次那个飞行的梦"、"这个梦和之前那个有什么区别"',
      '   - 不包含：只讨论当前梦境的不同方面',
      '',
      `## 当前上下文`,
      `当前梦境标题：《${dream.title}》`,
      contextSummary ? `最近对话：\n${contextSummary}` : '（这是对话的第一条消息）',
      '',
      '## 输出要求',
      '请严格按以下 JSON 格式输出，不要有任何其他文字：',
      '{',
      '  "intent": "dream_follow_up | statistics_query | dream_comparison",',
      '  "reason": "一句话解释判断依据",',
      '  "params": {',
      '    "type": "follow_up | statistics | comparison",',
      '    "data": { ... }  // follow_up 时省略 data 字段',
      '  }',
      '}',
      '',
      '## params 格式说明',
      '- intent=dream_follow_up 时：params = { "type": "follow_up" }',
      '- intent=statistics_query 时：params = { "type": "statistics", "data": { "queryType": "emotion_trend|symbol_rank|overview|dream_count", "timeRange": "自然语言时间范围", "limit": 10 } }',
      '- intent=dream_comparison 时：params = { "type": "comparison", "data": { "dreamKeywords": ["关键词1"], "includeCurrentDream": true } }',
      '',
      '## 关键规则',
      '- 如果无法确定，默认选择 dream_follow_up',
      '- 必须考虑对话上下文，不能只看当前消息',
    ].join('\n');

    return [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userInput },
    ];
  }

  // ==================== 统计总结 Prompt ====================

  /**
   * 构建统计数据自然语言总结 Prompt
   *
   * 为什么把原始数据直接喂给 LLM 而非预处理？
   * - 数据量小（最多几十条聚合结果），不会超 token 限制
   * - LLM 能根据用户原始问题灵活组织回答，比模板更自然
   */
  buildStatisticsSummaryMessages(
    userQuestion: string,
    rawData: string,
  ): { role: 'system' | 'user'; content: string }[] {
    const systemPrompt = [
      '你是 DreamScope 的数据分析助手。请根据用户的问题和查询到的统计数据，用自然语言给出清晰的总结。',
      '',
      '回答要求：',
      '1. 全程使用中文',
      '2. 直接回答用户的问题，不要重复问题本身',
      '3. 用具体数字说话，但不要罗列原始数据',
      '4. 如果数据中有明显趋势或异常，主动指出',
      '5. 保持简洁，2-4 句话即可',
    ].join('\n');

    const userPrompt = [
      `用户问题：${userQuestion}`,
      '',
      '查询到的统计数据：',
      rawData,
    ].join('\n');

    return [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];
  }

  // ==================== 梦境对比 Prompt ====================

  /**
   * 构建梦境对比分析 Prompt
   *
   * 为什么限制最多 3 个梦境？
   * - 超过 3 个梦境的对比会让上下文过长，LLM 输出质量下降
   * - 用户通常只关心 2-3 个梦境之间的关系
   */
  buildComparisonMessages(
    userQuestion: string,
    dreamsData: string,
  ): { role: 'system' | 'user'; content: string }[] {
    const systemPrompt = [
      '你是 DreamScope 的梦境对比分析专家。请根据用户的问题和提供的多个梦境信息，进行结构化对比分析。',
      '',
      '分析维度：',
      '1. 主题相似性 — 梦境的核心主题是否相关',
      '2. 情绪变化 — 不同梦境之间的情绪演变',
      '3. 共同象征 — 反复出现的象征元素及其可能含义',
      '4. 差异点 — 关键的不同之处',
      '',
      '回答要求：',
      '1. 全程使用中文',
      '2. 先给出一句话总结，再展开分析',
      '3. 如果发现反复出现的主题或象征，重点指出',
      '4. 保持客观，不做医学诊断',
    ].join('\n');

    const userPrompt = [
      `用户问题：${userQuestion}`,
      '',
      '待对比的梦境信息：',
      dreamsData,
    ].join('\n');

    return [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];
  }
}
