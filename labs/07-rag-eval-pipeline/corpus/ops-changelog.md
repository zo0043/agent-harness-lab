# Runtime & Gateway Operations Changelog

## 1. Upstream Model Channel Rotation (2026-Q4)

多上游聚合网关的模型通道会随供应商策略动态下线与轮换：

- **通道切换记录**：`qwen3.8-flash` 已从代理下架，现用 `qwen3.8-flash-next` 作为默认轻量工具调用模型（OpenAI 兼容 `tools` + SSE 流式分片重装均已回归通过）。
- **存活列表核查**：再次探测 `/v1/models` 端点确认无此模型，qwen 系现剩 `qwen3.8-flash-next` 与 `qwen3.8-max` 两个在线通道；切换模型前应先探测模型能力矩阵，避免路由到不支持 `functions` / `tool_calls` 的推理通道触发 `HTTP 400`。

## 2. Context Compaction Telemetry & Guardrails

长会话运行时的上下文预算与头尾保留摘要实测记录：

- **低阈值压缩压测**：将压缩触发阈值压至 600 tokens 后跑完整多工具读写链路，实测触发头尾保留摘要（保留 `system` + 首条 `user` 目标与末尾最近消息窗口，把旧消息摘要化后开新上下文继续），日志输出 `[压缩] 摘要 3 条，保留 9 条`，端到端含多次工具往返全程 105s，未发生目标遗忘或重复执行。

## 3. Production Harness Postmortem Fixes

在从零构建 Agent Harness 过程中定位并消除的 5 类典型运行时缺陷：

1. **ESM 路径解析陷阱**：`fileURLToPath(import.meta.url)` 返回的是当前文件路径而非目录，直接 `resolve(file, "..")` 会少退一级目录导致配置文件静默未加载。
2. **ES Module 静态导入提升（Import Hoisting）**：若 LLM 客户端在模块顶层求值时立即固化 `process.env.LLM_BASE_URL`，入口文件晚于 `import` 执行的环境变量注入将完全失效；应在调用期惰性读取或使用动态 `await import()`。
3. **SSE 跨帧 JSON 分片**：流式 `tool_calls[].function.arguments` 会被任意切分到多个 `data:` 帧，必须按 `index` 槽位累积完整字符串后再一次性 `JSON.parse`。
4. **工具名首尾空白污染**：部分上游代理输出的 `function.name` 携带尾随空格，注册表查找前必须 `.trim()`。
5. **未知状态防盲重放**：进程在 `tool_intent` 落盘后、`tool_exec` 落盘前崩溃时，恢复器对非只读工具严禁自动重放，必须回填未知状态提示并强制先做只读核验。
