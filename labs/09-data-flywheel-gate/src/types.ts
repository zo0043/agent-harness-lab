// ============================================================
// 类型定义 —— 数据飞轮台账与门禁契约
// ============================================================

/** 方向标签（黄金方向 ground truth 与 labeler 预测共用；'none' = 无方向即噪声） */
export type Direction = 'bullish' | 'bearish' | 'neutral' | 'none';

/**
 * 生产台账行契约：
 *   prompt_version / model_version / harness_commit（三版本锚点，支撑单变量归因）
 *   outcome_status（pending/labeled/skipped）、published（反事实同口径评估）
 *   due_step（逻辑时钟延迟标签窗口）
 */
export interface LedgerRow {
  id: string;
  input: string;
  direction: Direction;
  dirty: boolean;
  dedupe_key: string;
  prompt_version: string;
  model_version: string;
  harness_commit: string;
  outcome_status: 'pending' | 'labeled' | 'skipped';
  skipped_reason?: string;
  raw_label?: Direction;
  published: boolean;
  due_step: number;
  skip_when_due: boolean;
}

/** 指标报告（二进制「有信号 vs 无信号」稀疏信号 precision 口径） */
export interface MetricReport {
  precision: number;
  recall: number;
  f1: number;
  errors: number;   // fp + fn
  decisive: number; // tp + fp（labeler 给出明确方向的行数）
  accuracy: number;
}

/** 决策门禁输出：action 只有 propose/reject（禁 auto-apply 是类型级约束，无 apply 态） */
export interface Decision {
  action: 'propose' | 'reject';
  reason: string;
  attributable: boolean;
}

/** round() 的一次「只动 prompt」变更记录 */
export interface RoundEdit {
  file: string;
  hash: string;
}
export interface RoundResult {
  prompt_version: string;
  edits: RoundEdit[];
}