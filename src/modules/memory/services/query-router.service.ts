import { Injectable } from '@nestjs/common';

export type MemoryRouteLabel =
  | 'profile_fact'
  | 'semi_structured_memory'
  | 'session_context'
  | 'knowledge_rag'
  | 'multimodal';

export interface QueryRouteResult {
  labels: MemoryRouteLabel[];
  reasons: string[];
}

@Injectable()
export class QueryRouterService {
  route(query: string): QueryRouteResult {
    const normalized = query.trim();
    const labels = new Set<MemoryRouteLabel>();
    const reasons: string[] = [];

    if (normalized.length === 0) {
      labels.add('session_context');
      reasons.push('empty_query_defaults_to_session_context');
      return { labels: [...labels], reasons };
    }

    if (/(年龄|多大|手机号|电话|性别|生日|名字|昵称)/.test(normalized)) {
      labels.add('profile_fact');
      reasons.push('matched_profile_fact_keywords');
    }

    if (/(记得|偏好|喜欢|不喜欢|习惯|长期|一直|上次说过)/.test(normalized)) {
      labels.add('semi_structured_memory');
      reasons.push('matched_long_term_memory_keywords');
    }

    if (/(刚才|刚刚|上轮|之前|前面|刚提到|第二个点|上一条)/.test(normalized)) {
      labels.add('session_context');
      reasons.push('matched_session_context_keywords');
    }

    if (/(图片|照片|截图|附件|这张图|那张图|图里|OCR)/.test(normalized)) {
      labels.add('multimodal');
      reasons.push('matched_multimodal_keywords');
    }

    if (/(弗洛伊德|拉康|周公|理论|象征|含义|为什么|解释|依据)/.test(normalized)) {
      labels.add('knowledge_rag');
      reasons.push('matched_knowledge_keywords');
    }

    if (labels.size === 0) {
      labels.add('semi_structured_memory');
      labels.add('session_context');
      reasons.push('fallback_to_memory_and_session');
    }

    return { labels: [...labels], reasons };
  }
}
