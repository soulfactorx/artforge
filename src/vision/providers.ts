// 플러그형 비전 모델. 사용자가 원하는 모델(엔드포인트, 모델 이름, API 키)을 등록해 씁니다.
// - anthropic: Claude (공식 SDK)
// - openai: OpenAI 호환 /chat/completions (OpenAI, OpenRouter, Groq, Together, LM Studio, vLLM, llama.cpp 서버 등)
// - gemini: Google Gemini generateContent
// - ollama: 로컬 Ollama /api/chat
import { parseVisionResult, VISION_JSON_SCHEMA, VISION_SYSTEM_PROMPT, type VisionResult } from './schema';
import { recordUsage, type UsagePurpose } from '../store/usage';

interface CallResult {
  text: string;
  input: number;
  output: number;
  unknown?: boolean;
}

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** 호출 하나를 감싸 토큰 사용량과 걸린 시간을 기록합니다 */
async function tracked(cfg: VisionModelConfig, purpose: UsagePurpose, run: () => Promise<CallResult>): Promise<string> {
  const t0 = performance.now();
  const base = { ts: Date.now(), purpose, modelId: cfg.id, modelLabel: cfg.label, provider: cfg.provider, model: cfg.model };
  try {
    const r = await run();
    recordUsage({ ...base, input: r.input, output: r.output, unknown: r.unknown, ms: Math.round(performance.now() - t0), ok: true });
    return r.text;
  } catch (e) {
    recordUsage({ ...base, input: 0, output: 0, ms: Math.round(performance.now() - t0), ok: false, error: (e as Error).message.slice(0, 200) });
    throw e;
  }
}

export type ProviderKind = 'anthropic' | 'openai' | 'gemini' | 'ollama';

export interface VisionModelConfig {
  id: string;
  label: string;
  provider: ProviderKind;
  baseUrl: string;
  model: string;
  apiKey: string;
  /** OpenAI 호환: response_format json_object 사용 여부(일부 로컬 서버는 미지원) */
  jsonMode: boolean;
}

export interface ProviderInfo {
  kind: ProviderKind;
  name: string;
  defaultBaseUrl: string;
  modelPlaceholder: string;
  needsKey: boolean;
  note: string;
}

export const PROVIDERS: ProviderInfo[] = [
  {
    kind: 'anthropic',
    name: 'Anthropic Claude',
    defaultBaseUrl: 'https://api.anthropic.com',
    modelPlaceholder: 'claude-opus-5-5',
    needsKey: true,
    note: '공식 SDK로 브라우저에서 직접 호출합니다. 구조화 출력(JSON 스키마)을 써서 응답이 항상 양식에 맞습니다.',
  },
  {
    kind: 'openai',
    name: 'OpenAI 호환 API',
    defaultBaseUrl: 'https://api.openai.com/v1',
    modelPlaceholder: '이미지 입력을 지원하는 모델 이름',
    needsKey: true,
    note: 'OpenAI, OpenRouter, Groq, Together 같은 클라우드와 LM Studio, vLLM, llama.cpp 같은 로컬 서버 모두 /chat/completions 형식이면 됩니다.',
  },
  {
    kind: 'gemini',
    name: 'Google Gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    modelPlaceholder: 'gemini-...-flash 계열',
    needsKey: true,
    note: 'Google AI Studio에서 받은 API 키를 씁니다.',
  },
  {
    kind: 'ollama',
    name: 'Ollama (내 컴퓨터)',
    defaultBaseUrl: 'http://localhost:11434',
    modelPlaceholder: 'qwen2.5vl, llama3.2-vision, gemma3 등',
    needsKey: false,
    note: '무료·오프라인. 브라우저에서 부르려면 OLLAMA_ORIGINS 환경 변수에 이 앱 주소를 허용해야 합니다.',
  },
];

export interface VisionImage {
  base64: string;
  mediaType: 'image/jpeg';
}

const USER_TEXT = '이 이미지를 분석해 양식에 맞는 JSON 하나로만 답해 줘.';

function trimSlash(u: string) {
  return u.replace(/\/+$/, '');
}

async function postJson(url: string, body: unknown, headers: Record<string, string>, signal?: AbortSignal) {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal });
  } catch (e) {
    throw new Error(`연결 실패: ${(e as Error).message}. 주소가 맞는지, CORS(브라우저 직접 호출)를 허용하는지 확인해 주세요.`);
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`JSON이 아닌 응답: ${text.slice(0, 200)}`);
  }
}

async function callAnthropic(cfg: VisionModelConfig, img: VisionImage, signal?: AbortSignal): Promise<CallResult> {
  // SDK는 Claude를 쓸 때만 불러옵니다(첫 화면 용량 절약).
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({
    apiKey: cfg.apiKey,
    baseURL: cfg.baseUrl || undefined,
    // 키는 사용자 브라우저에만 저장되고 사용자 본인이 호출합니다.
    dangerouslyAllowBrowser: true,
  });
  const response = await client.messages.create(
    {
      model: cfg.model,
      max_tokens: 16000,
      system: VISION_SYSTEM_PROMPT,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: VISION_JSON_SCHEMA as unknown as Record<string, unknown> } },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.base64 } },
            { type: 'text', text: USER_TEXT },
          ],
        },
      ],
    },
    { signal },
  );
  if (response.stop_reason === 'refusal') throw new Error('모델이 이 이미지 분석을 거절했습니다');
  const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  if (!text) throw new Error(`빈 응답 (stop_reason: ${response.stop_reason})`);
  return { text, ...anthropicUsage(response.usage) };
}

function anthropicUsage(u: unknown) {
  const o = (u ?? {}) as Record<string, unknown>;
  return { input: n(o.input_tokens) + n(o.cache_read_input_tokens) + n(o.cache_creation_input_tokens), output: n(o.output_tokens), unknown: !u };
}
function openaiUsage(data: Record<string, unknown>) {
  const u = data?.usage as Record<string, unknown> | undefined;
  return { input: n(u?.prompt_tokens), output: n(u?.completion_tokens), unknown: !u };
}
function geminiUsage(data: Record<string, unknown>) {
  const u = data?.usageMetadata as Record<string, unknown> | undefined;
  return { input: n(u?.promptTokenCount), output: n(u?.candidatesTokenCount) + n(u?.thoughtsTokenCount), unknown: !u };
}
function ollamaUsage(data: Record<string, unknown>) {
  return { input: n(data?.prompt_eval_count), output: n(data?.eval_count), unknown: data?.eval_count === undefined };
}

async function callOpenAI(cfg: VisionModelConfig, img: VisionImage, signal?: AbortSignal): Promise<CallResult> {
  const headers: Record<string, string> = {};
  if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
  const body: Record<string, unknown> = {
    model: cfg.model,
    messages: [
      { role: 'system', content: VISION_SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'text', text: USER_TEXT },
          { type: 'image_url', image_url: { url: `data:${img.mediaType};base64,${img.base64}` } },
        ],
      },
    ],
  };
  if (cfg.jsonMode) body.response_format = { type: 'json_object' };
  const data = await postJson(`${trimSlash(cfg.baseUrl)}/chat/completions`, body, headers, signal);
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== 'string') throw new Error('응답에 choices[0].message.content가 없습니다');
  return { text, ...openaiUsage(data) };
}

async function callGemini(cfg: VisionModelConfig, img: VisionImage, signal?: AbortSignal): Promise<CallResult> {
  const url = `${trimSlash(cfg.baseUrl)}/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`;
  const data = await postJson(
    url,
    {
      systemInstruction: { parts: [{ text: VISION_SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ inline_data: { mime_type: img.mediaType, data: img.base64 } }, { text: USER_TEXT }] }],
      generationConfig: { responseMimeType: 'application/json' },
    },
    { 'x-goog-api-key': cfg.apiKey },
    signal,
  );
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts) ? parts.map((p: { text?: string }) => p.text ?? '').join('') : '';
  if (!text) throw new Error('Gemini 응답에 텍스트가 없습니다');
  return { text, ...geminiUsage(data) };
}

async function callOllama(cfg: VisionModelConfig, img: VisionImage, signal?: AbortSignal): Promise<CallResult> {
  const data = await postJson(
    `${trimSlash(cfg.baseUrl)}/api/chat`,
    {
      model: cfg.model,
      stream: false,
      format: VISION_JSON_SCHEMA,
      messages: [
        { role: 'system', content: VISION_SYSTEM_PROMPT },
        { role: 'user', content: USER_TEXT, images: [img.base64] },
      ],
    },
    {},
    signal,
  );
  const text = data?.message?.content;
  if (typeof text !== 'string') throw new Error('Ollama 응답에 message.content가 없습니다');
  return { text, ...ollamaUsage(data) };
}

export async function analyzeWithVision(cfg: VisionModelConfig, img: VisionImage, signal?: AbortSignal, purpose: UsagePurpose = 'card'): Promise<VisionResult> {
  if (!cfg.model.trim()) throw new Error('모델 이름이 비어 있습니다');
  const call = { anthropic: callAnthropic, openai: callOpenAI, gemini: callGemini, ollama: callOllama }[cfg.provider];
  let lastError: unknown;
  // 스키마 검증에 실패하면 한 번 더 요청합니다(설계서 10.2).
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const text = await tracked(cfg, purpose, () => call(cfg, img, signal));
      return parseVisionResult(text);
    } catch (e) {
      lastError = e;
      if (signal?.aborted) break;
      if (e instanceof Error && /HTTP 4\d\d|연결 실패/.test(e.message)) break;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/** 연결 테스트용 작은 이미지(64×64 그라디언트) */
export function testImage(): VisionImage {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 64, 64);
  g.addColorStop(0, '#f39c12');
  g.addColorStop(1, '#c0392b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(32, 32, 14, 0, Math.PI * 2);
  ctx.fill();
  return { base64: c.toDataURL('image/jpeg', 0.9).split(',')[1], mediaType: 'image/jpeg' };
}

// ───────── 글만 주고받는 JSON 호출(AI 대전 상대용). 같은 등록 모델을 그대로 씁니다.

export interface TextJsonRequest {
  system: string;
  user: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
}

export async function chatJson(cfg: VisionModelConfig, req: TextJsonRequest, signal?: AbortSignal, purpose: UsagePurpose = 'battle'): Promise<string> {
  if (!cfg.model.trim()) throw new Error('모델 이름이 비어 있습니다');
  return tracked(cfg, purpose, () => chatJsonRaw(cfg, req, signal));
}

async function chatJsonRaw(cfg: VisionModelConfig, req: TextJsonRequest, signal?: AbortSignal): Promise<CallResult> {
  if (cfg.provider === 'anthropic') {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    const client = new Anthropic({ apiKey: cfg.apiKey, baseURL: cfg.baseUrl || undefined, dangerouslyAllowBrowser: true });
    const response = await client.messages.create(
      {
        model: cfg.model,
        max_tokens: req.maxTokens ?? 2000,
        system: req.system,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: req.schema } },
        messages: [{ role: 'user', content: req.user }],
      },
      { signal },
    );
    if (response.stop_reason === 'refusal') throw new Error('모델이 응답을 거절했습니다');
    const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    if (!text) throw new Error(`빈 응답 (stop_reason: ${response.stop_reason})`);
    return { text, ...anthropicUsage(response.usage) };
  }
  if (cfg.provider === 'openai') {
    const headers: Record<string, string> = {};
    if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
    const body: Record<string, unknown> = {
      model: cfg.model,
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: req.user },
      ],
    };
    if (cfg.jsonMode) body.response_format = { type: 'json_object' };
    const data = await postJson(`${trimSlash(cfg.baseUrl)}/chat/completions`, body, headers, signal);
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== 'string') throw new Error('응답에 choices[0].message.content가 없습니다');
    return { text, ...openaiUsage(data) };
  }
  if (cfg.provider === 'gemini') {
    const data = await postJson(
      `${trimSlash(cfg.baseUrl)}/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`,
      {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: 'user', parts: [{ text: req.user }] }],
        generationConfig: { responseMimeType: 'application/json' },
      },
      { 'x-goog-api-key': cfg.apiKey },
      signal,
    );
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts) ? parts.map((p: { text?: string }) => p.text ?? '').join('') : '';
    if (!text) throw new Error('Gemini 응답에 텍스트가 없습니다');
    return { text, ...geminiUsage(data) };
  }
  const data = await postJson(
    `${trimSlash(cfg.baseUrl)}/api/chat`,
    {
      model: cfg.model,
      stream: false,
      format: req.schema,
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: req.user },
      ],
    },
    {},
    signal,
  );
  const text = data?.message?.content;
  if (typeof text !== 'string') throw new Error('Ollama 응답에 message.content가 없습니다');
  return { text, ...ollamaUsage(data) };
}
