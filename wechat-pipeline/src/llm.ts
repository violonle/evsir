// 通用 OpenAI 兼容大模型客户端（支持 DeepSeek / 百炼 / OpenAI / Moonshot / OpenRouter 等）

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature?: number;
  timeoutMs?: number;
  enableThinking?: boolean;
}

export interface LlmResponse {
  content: string;
  model: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

export async function callChatModel(
  cfg: LlmConfig,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
): Promise<LlmResponse> {
  if (!cfg.apiKey) {
    throw new Error("未配置 LLM_API_KEY。请在 wechat-pipeline/.env 中填入你的大模型 API Key，或使用 --dry-run 仅导出证据包与 Prompt。");
  }

  const cleaned = cfg.baseUrl.replace(/\/+$/, "");
  const endpoint = cleaned.endsWith("/chat/completions") ? cleaned : `${cleaned}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs ?? 240_000);

  const payload: Record<string, unknown> = {
    model: cfg.model,
    temperature: cfg.temperature ?? 0.7,
    messages,
  };
  if (cfg.enableThinking === false) {
    payload.chat_template_kwargs = { enable_thinking: false };
  }

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`模型接口调用失败 (HTTP ${res.status}): ${errText.slice(0, 400)}`);
    }

    const json = (await res.json()) as any;
    const content = json?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("模型返回内容为空，请检查模型名称与接口兼容性。");
    }

    return {
      content: content.trim(),
      model: json?.model ?? cfg.model,
      usage: json?.usage,
    };
  } finally {
    clearTimeout(timer);
  }
}
