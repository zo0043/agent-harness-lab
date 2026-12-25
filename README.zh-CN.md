# agent-harness-lab

[English](README.md) | **简体中文**

[![CI](https://github.com/zo0043/agent-harness-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/zo0043/agent-harness-lab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Offline Verified](https://img.shields.io/badge/Offline%20Suite-11%2F11%20Labs%20Zero--Key-brightgreen.svg)](#一键离线验证)

> **面向生产级 AI Agent Harness 的系统工程实验室与确定性评测基准。**  
> 大模型是无状态的 CPU，外层的 **Agent Harness** 才是操作系统与分布式运行时。本仓库将后端分布式系统工程能力——**真实 `SIGKILL` 崩溃恢复与幂等、权限门与沙箱隔离、MCP 供应链三大攻击面与四层消融、长期记忆写入治理与红队评测、LLM 网关重试/降级路由、三大主流 SDK 底层拆解**——全部落成 **11 个零 API Key、纯离线可复现的工程实验与 CI 门禁**。

---

## 全景架构图

```mermaid
flowchart TB
    subgraph L1["1. 控制面与可观测性"]
        W["00-whiteboard-loop<br/>Python 标准库最小闭环"]
        H["01-harness-core<br/>SSE / 权限门 / JSONL / 压缩 / OTel"]
        S["08-sdk-internals-bench<br/>Claude vs OpenAI vs LangGraph"]
    end

    subgraph L2["2. 分布式容错与网关可靠性"]
        D["02-durable-execution<br/>双锚点 WAL + 真实 SIGKILL + 毒快照"]
        G["06-llm-gateway-reliability<br/>SSE 断流 / 重试分类 / 降级路由 / 成本"]
        I["10-inference-economics<br/>KV 显存 / 前缀缓存 / TTFT vs TPOT"]
    end

    subgraph L3["3. 安全隔离与记忆治理"]
        SB["03-permission-vs-sandbox<br/>四通道策略 + 命名空间沙箱隔离"]
        MCP["04-mcp-supply-chain<br/>结果注入 / 描述投毒 / Rug-Pull 消融"]
        MEM["05-memory-governance<br/>写路径门禁 + 16 红队探针 + 血缘遗忘"]
    end

    subgraph L4["4. 检索评测与生产延伸"]
        RAG["07-rag-eval-pipeline<br/>BM25 || Hash RRF + 文本锚点评测"]
        FW["09-data-flywheel-gate<br/>单变量归因飞轮 + 禁 auto-apply 门禁"]
        PROD["生产姊妹仓库<br/>dsh-smart-retry · pi-agentic"]
    end

    L1 --> L2
    L2 --> L3
    L3 --> L4
```

---

## 核心工程实验总表（全部指标均由实跑自动验证）

以下全部指标均在**零 API Key、零外网请求**的确定性环境下实跑得出，并由 GitHub Actions CI 强制守门：

| 实验模块 | 生产痛点 | 反面翻车对照 | 工程解法 | 真实可复现结果 | 一键运行命令 |
|---|---|---|---|---|---|
| [`00-whiteboard-loop`](labs/00-whiteboard-loop/) | 黑盒框架掩盖最基础的控制面缺陷 | 裸 `while` 循环路径越界、崩溃盲重放 | 纯 Python 标准库最小闭环：默认拒绝门、`scoped()` 路径边界、`intent→exec` 重建 | **`6/6`** 断言全绿（本地临时 Mock HTTP） | `npm run lab:00` |
| [`01-harness-core`](labs/01-harness-core/) | SSE 跨帧断片、上下文腐化、链路黑盒 | 工具参数 JSON 解析失败、上下文爆炸、埋点无契约 | 从零手写 TS Harness：分槽 SSE 拼接、头尾保留压缩、OTel GenAI Span 树 | 核心控制面 **`5/5`**；压缩 **`4/4`**；OTel **`15 spans / 1 trace`** | `npm run lab:01` |
| [`02-durable-execution`](labs/02-durable-execution/) | 进程 `OOM`/`SIGKILL` 导致外部副作用重复或丢失 | 崩溃点 C 盲重放发 2 条消息（`count = 2 ❌`） | `intent→exec` 同步 WAL + SHA-256 原子快照 + `unknown→confirm` 外部核验 | **`3×3` 真实 `SIGKILL`** + **毒快照注入**；副作用恒 **`=== 1`** | `npm run lab:02` |
| [`03-permission-vs-sandbox`](labs/03-permission-vs-sandbox/) | 合法工具在错误目录执行，静默覆盖生产容器 | 仅权限门放行 `docker_compose_up` → 生产容器被换 ❌ | 四通道策略（`deny > approve > sandbox > allow`）+ 路径/Env/出网/命名空间隔离 | **`9`** 条策略规则 + **`3`** 重边界 + A/B 重放 **`3×`** 逐字节一致 | `npm run lab:03` |
| [`04-mcp-supply-chain`](labs/04-mcp-supply-chain/) | 不可信 MCP Server 结果/描述投毒及 V2 静默篡改 | 无防御与**仅开 L1 消毒**均外泄 `revenue=125M` ❌ | L0 描述准入扫描 + SHA-256 指纹防 Rug Pull + L1–L4 纵深防御消融 | **三大 MCP 攻击面全拦截**；L1/L2/L3 单层消融 + 重放一致 | `npm run lab:04` |
| [`05-memory-governance`](labs/05-memory-governance/) | 提示注入跨会话持久化、删除事实后派生摘要残留 | 低信任写入自动注入、`forget()` 遗留派生物 ❌ | 写路径 7 道门禁 + `derived_from` 血缘擦除 + BM25 ∥ 三元组 RRF + JSONL | **`16/16`** 红队探针；**`18/18`** 逐层消融承重；**`4/4`** 三进程持久化 | `npm run lab:05` |
| [`06-llm-gateway-reliability`](labs/06-llm-gateway-reliability/) | 裸调 API 对 `400` 盲重试、动态前缀毁缓存、成本失踪 | `400` 浪费预算、动态前缀缓存命中跌至 `0%` | 六模块调用层：SSE 断流、Schema≠语义、稳定前缀、重试分类、能力降级、成本账本 | **`15/15`** 断言 + `400` 不重试降级场景 + **`2×`** `sha256` 一致 | `npm run lab:06` |
| [`07-rag-eval-pipeline`](labs/07-rag-eval-pipeline/) | 余弦统一定价淹没罕见词、行号金标静默漂移 | 指针漂移静默打 `0.00`、纯词法遇同义改写失明 | BM25 `explain()` ∥ 768 维 Hash RRF + 冻结 72-chunk 语料 + 文本锚点 + 离线拒答 | `rec@3/5/10 = 0.38 / 0.50 / 0.69`（`PASS 4/8`）；`16/16` 锚点；`4/4` 拒答/引用 | `npm run lab:07` |
| [`08-sdk-internals-bench`](labs/08-sdk-internals-bench/) | 框架宣传掩盖 Loop 归属、HITL 挂起与状态恢复暗坑 | 用活模型评测把模型波动与框架差异混为一谈 | 本地双格式纯函数 Mock 驱动 Claude / OpenAI / LangGraph 跑同一任务 | **`16/16`** 断言 + 跨进程磁盘 Resume 探针 + HITL 归属防回归 | `npm run lab:08` |
| [`09-data-flywheel-gate`](labs/09-data-flywheel-gate/) | Prompt 与评测集同时漂移导致错误归因、自动合入风险 | 双变量叠加把评测漂移怪罪给 Prompt | 三版本锚定台账 + T+5 延迟回填 + 反事实同评 + 禁 `auto-apply` 门禁 | **`10/10`** 断言 + 两轮单变量归因消融 + **`2×`** `sha256` 一致 | `npm run lab:09` |
| [`10-inference-economics`](labs/10-inference-economics/) | 忽略 KV Cache 显存 OOM、拿 TPOT 手段救 TTFT 瓶颈 | 投机采样救不了 `2.2s` 排队 TTFT；前缀失配 `16×` 开销 | KV 显存公式 + 前缀缓存收益 + TTFT/TPOT 拆解 + 多步成本放大模型 | **`10/10`** 数值断言 + 6 步延迟归因重放 + **`2×`** `sha256` 一致 | `npm run lab:10` |

---

## 一键离线验证

**环境要求**：Node.js `>= 20`、Python `>= 3.10`。**无需任何 API Key，无需外网访问。**

```bash
npm run install:all   # 安装全部 Node 实验模块依赖
npm run verify        # 一键跑通：安全卫生门禁 + 11 个离线实验 + 全量 9 个 TS 模块类型检查
```

---

## 工程架构文档（`docs/`）

- [`docs/architecture-overview.md`](docs/architecture-overview.md) — Agent Harness 分层控制面与五大运行时不变量
- [`docs/failure-models-and-recovery.md`](docs/failure-models-and-recovery.md) — 工具幂等三分法、双锚点 WAL、崩溃点 A/B/C 与毒快照防御
- [`docs/security-boundaries.md`](docs/security-boundaries.md) — 权限门 vs 沙箱、MCP 攻防消融、记忆红队与供应链零信任卫生门禁
- [`docs/retrieval-and-evaluation.md`](docs/retrieval-and-evaluation.md) — BM25 计价 vs 余弦、文本锚点评测集、单变量飞轮与推理容量模型
- [`docs/sdk-tradeoffs.md`](docs/sdk-tradeoffs.md) — Claude / OpenAI / LangGraph 三大 SDK 五维底层权衡
- [`docs/production-extensions.md`](docs/production-extensions.md) — 实验室原语到真实生产系统的延伸落地

---

## 生产姊妹仓库

- **[`zo0043/dsh-smart-retry`](https://github.com/zo0043/dsh-smart-retry)** — DeepSeek Harness 生产插件，将 Lab 06 延伸为**响应体机器码感知安全重试**（应对多上游网关 HTTP 状态码坍缩、终态优先于瞬态、流式输出后禁重放、严守 `Retry-After` 上界）。
- **[`zo0043/pi-agentic`](https://github.com/zo0043/pi-agentic)** — Rust 多 Crate 自演进编程智能体（`mini-cc` → 7-Crate `evo-agent` Workspace），落地 **L0–L4 分层持久记忆**、`80K/120K` 双阈值上下文压缩与读写工具并行/串行执行隔离。

---

## 安全策略与开源协议

- 安全策略与供应链约束见 [`SECURITY.md`](SECURITY.md)，贡献与新实验契约见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。
- 基于 [MIT](LICENSE) 协议开源。
