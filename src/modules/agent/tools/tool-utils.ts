/**
 * Tool 参数读取工具函数
 *
 * 为什么提取到共享模块：
 * 4 个 Tool 都需要从 Record<string, unknown> 中安全读取参数，
 * 逻辑完全相同，提取避免重复代码
 */

/** 读取必填字符串参数，为空则抛错 */
export function readRequiredString(
  toolName: string,
  args: Record<string, unknown>,
  key: string,
): string {
  const value = args[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${toolName}.${key} 必须是非空字符串`);
  }
  return value.trim();
}

/** 读取可选整数参数，缺省返回默认值 */
export function readOptionalInteger(
  toolName: string,
  args: Record<string, unknown>,
  key: string,
  defaultValue: number,
): number {
  const value = args[key];
  if (value === undefined) {
    return defaultValue;
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error(`${toolName}.${key} 必须是整数`);
  }
  return value;
}
