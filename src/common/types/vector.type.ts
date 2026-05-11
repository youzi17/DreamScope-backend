/**
 * TypeORM 自定义 vector 类型
 *
 * pgvector 扩展提供了 vector 类型，但 TypeORM 原生不支持。
 * 这里通过模块扩展，让 TypeORM 能识别 vector 类型。
 *
 * 使用方式：
 * @Column({ type: 'vector', transformer: vectorTransformer })
 * embedding!: number[];
 */

/**
 * 向量转换器
 *
 * 用于在 JavaScript 数组和 PostgreSQL vector 字符串之间转换。
 * PostgreSQL vector 类型存储格式：'[1,2,3]'
 */
export const vectorTransformer = {
  to(value: number[] | null): string | null {
    if (value === null || value === undefined) return null;
    return `[${value.join(',')}]`;
  },
  from(value: string | null): number[] | null {
    if (value === null || value === undefined) return null;
    // 移除方括号，按逗号分割，转换为数字
    const cleaned = value.replace(/^\[|\]$/g, '');
    if (!cleaned) return [];
    return cleaned.split(',').map(Number);
  },
};
