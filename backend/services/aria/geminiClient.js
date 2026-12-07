// Google Gemini client for Aria (REST API, no SDK needed).
// - Streams answers token-by-token (Server-Sent Events from Google).
// - Runs the tool-calling loop: the model asks for ledger data, we run the tool and send results back.
// - Resilient: when a model is rate-limited, overloaded or too slow, Aria puts it on a short cooldown and
//   continues with the next model — even in the middle of an answer, carrying over the data already fetched.

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const REQUEST_TIMEOUT_MS = 90_000;
const FIRST_CHUNK_TIMEOUT_MS = Number(process.env.ARIA_FIRST_CHUNK_TIMEOUT_MS) || 20_000;
const RETRYABLE_STATUS = new Set([404, 408, 429, 500, 502, 503, 504]);
const MAX_COOLDOWN_MS = 10 * 60_000;
// When every model has failed, wait (once) this long at most for the first one to come off cooldown.
// Free-tier rate limits are per minute, so this usually saves the answer.
const MAX_WAIT_FOR_MODEL_MS = Number(process.env.ARIA_MAX_WAIT_FOR_MODEL_MS ?? 30_000);

export class GeminiError extends Error {
  constructor(message, { status = 0, retryable = false, code = 'AI_ERROR', retryAfterMs = null } = {}) {
    super(message);
    this.name = 'GeminiError';
    this.status = status;
    this.retryable = retryable;
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

export const isGeminiConfigured = () => Boolean(process.env.GEMINI_API_KEY?.trim());

export const getModelChain = () => {
  const primary = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const fallbacks = (process.env.GEMINI_FALLBACK_MODELS ?? 'gemini-3.5-flash,gemini-2.5-flash')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  return [...new Set([primary, ...fallbacks])];
};

// ---------------------------------------------------------------------------
// Model cooldowns (circuit breaker)
// ---------------------------------------------------------------------------
const cooldowns = new Map(); // model -> timestamp until which it should be skipped

const coolDown = (model, ms) => {
  const duration = Math.min(Math.max(ms || 0, 5_000), MAX_COOLDOWN_MS);
  cooldowns.set(model, Date.now() + duration);
  console.warn(`[Aria] ${model} paused for ${Math.round(duration / 1000)}s`);
};

/** Milliseconds until the first model in the chain comes off cooldown (0 if one is ready). */
const msUntilAModelIsReady = () => {
  const now = Date.now();
  return Math.max(0, Math.min(...getModelChain().map((m) => (cooldowns.get(m) || 0) - now)));
};

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason);
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
});

/** Models in preference order, skipping those on cooldown (unless every model is cooling down). */
const availableModels = () => {
  const now = Date.now();
  const chain = getModelChain();
  const ready = chain.filter((m) => (cooldowns.get(m) || 0) <= now);
  return ready.length ? ready : chain;
};

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
// Thinking makes answers slower without making tool use or figures more accurate
// here (every number comes from a tool), so each model uses the least thinking it
// accepts. If a model rejects a setting with a 400, the next, more permissive
// setting is used for that model from then on.
const THINKING_LADDERS = [
  [/^gemini-([3-9]|\d{2,})/, [{ thinkingLevel: 'minimal' }, { thinkingLevel: 'low' }, undefined]],
  [/^gemini-2\.5-flash(?!-lite)/, [{ thinkingBudget: 0 }, undefined]],
];
const thinkingStep = new Map(); // model -> index into its ladder
const thinkingLadder = (model) => THINKING_LADDERS.find(([pattern]) => pattern.test(model))?.[1] ?? [undefined];
export const thinkingConfigFor = (model) => thinkingLadder(model)[thinkingStep.get(model) || 0];
/** After a 400 about thinking: move the model to its next setting. False if there is none left. */
export const relaxThinking = (model) => {
  const next = (thinkingStep.get(model) || 0) + 1;
  if (next >= thinkingLadder(model).length) return false;
  thinkingStep.set(model, next);
  console.warn(`[Aria] ${model} rejected the thinking setting; using ${JSON.stringify(thinkingConfigFor(model) ?? 'default')}`);
  return true;
};
const isThinkingRejection = (error) => error instanceof GeminiError && error.status === 400 && /thinking/i.test(error.message);

const parseRetryDelay = (body) => {
  const info = body?.error?.details?.find((d) => String(d['@type']).endsWith('RetryInfo'));
  const match = /^([\d.]+)s$/.exec(info?.retryDelay || '');
  return match ? Math.ceil(Number(match[1]) * 1000) : null;
};

const toGeminiError = async (response) => {
  let message = `AI service error (HTTP ${response.status})`;
  let retryAfterMs = null;
  try {
    const body = await response.json();
    if (body?.error?.message) message = body.error.message;
    retryAfterMs = parseRetryDelay(body);
  } catch { /* body was not JSON */ }
  const badKey = [401, 403].includes(response.status) || (response.status === 400 && /api key/i.test(message));
  return new GeminiError(message, {
    status: response.status,
    retryable: RETRYABLE_STATUS.has(response.status),
    code: badKey ? 'AI_BAD_KEY' : response.status === 429 ? 'AI_RATE_LIMITED' : 'AI_ERROR',
    retryAfterMs,
  });
};

const buildBody = (model, { systemInstruction, contents, tools, toolMode, maxOutputTokens }, useThinking) => {
  const generationConfig = { maxOutputTokens };
  const thinking = useThinking ? thinkingConfigFor(model) : undefined;
  if (thinking) generationConfig.thinkingConfig = thinking;
  const body = { contents, generationConfig };
  if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };
  if (tools?.length) {
    body.tools = [{ functionDeclarations: tools }];
    body.toolConfig = { functionCallingConfig: { mode: toolMode || 'AUTO' } };
  }
  return body;
};

const postToGemini = async (model, method, body, signal) => {
  const query = method === 'streamGenerateContent' ? '?alt=sse' : '';
  try {
    const response = await fetch(`${API_BASE}/${encodeURIComponent(model)}:${method}${query}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY.trim() },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
    });
    if (!response.ok) throw await toGeminiError(response);
    return response;
  } catch (error) {
    throw normalizeError(error, signal);
  }
};

function normalizeError(error, signal) {
  if (error instanceof GeminiError) return error;
  if (signal?.aborted && signal.reason instanceof GeminiError) return signal.reason;
  if (signal?.aborted) return error;
  if (error?.name === 'TimeoutError') {
    return new GeminiError('The AI service took too long to respond.', { retryable: true, code: 'AI_TIMEOUT' });
  }
  return new GeminiError(`Could not reach the AI service: ${error?.message}`, { retryable: true, code: 'AI_UNREACHABLE' });
}

/** Parses Google's SSE stream into JSON chunks. */
async function* readSse(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let dataLines = [];
  const flush = function* () {
    if (!dataLines.length) return;
    const payload = dataLines.join('\n');
    dataLines = [];
    if (payload && payload !== '[DONE]') yield JSON.parse(payload);
  };
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).replace(/\r$/, '');
      buffer = buffer.slice(newline + 1);
      if (line === '') yield* flush();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
  }
  if (buffer.startsWith('data:')) dataLines.push(buffer.slice(5).trimStart());
  yield* flush();
}

/**
 * Streams one model turn. Returns all parts (text, functionCall, thought signatures) so they can be
 * sent back unchanged in the next request, which Gemini requires for tool calling.
 * Aborts with a retryable error if the model sends nothing within FIRST_CHUNK_TIMEOUT_MS.
 */
const streamTurn = async (model, request, { signal, onText, useThinking }) => {
  const started = Date.now();
  const turn = new AbortController();
  const turnSignal = AbortSignal.any([signal, turn.signal]);
  const slowTimer = setTimeout(() => turn.abort(new GeminiError(
    `${model} sent nothing for ${FIRST_CHUNK_TIMEOUT_MS / 1000}s`, { retryable: true, code: 'AI_SLOW' },
  )), FIRST_CHUNK_TIMEOUT_MS);

  const parts = [];
  let finishReason = null;
  let blockReason = null;
  let emitted = false;
  try {
    const response = await postToGemini(model, 'streamGenerateContent', buildBody(model, request, useThinking), turnSignal);
    for await (const chunk of readSse(response)) {
      clearTimeout(slowTimer);
      if (chunk.error) {
        throw new GeminiError(chunk.error.message || 'AI stream error', {
          status: chunk.error.code, retryable: RETRYABLE_STATUS.has(chunk.error.code),
          code: chunk.error.code === 429 ? 'AI_RATE_LIMITED' : 'AI_ERROR',
        });
      }
      if (chunk.promptFeedback?.blockReason) blockReason = chunk.promptFeedback.blockReason;
      const candidate = chunk.candidates?.[0];
      if (!candidate) continue;
      for (const part of candidate.content?.parts ?? []) {
        parts.push(part);
        if (typeof part.text === 'string' && part.text && !part.thought) {
          emitted = true;
          onText?.(part.text);
        }
      }
      if (candidate.finishReason) finishReason = candidate.finishReason;
    }
  } catch (error) {
    const normalized = normalizeError(error, turnSignal);
    // Part of the answer was already shown: a retry must tell the client to discard it.
    if (emitted && normalized instanceof GeminiError) normalized.midAnswer = true;
    throw normalized;
  } finally {
    clearTimeout(slowTimer);
  }

  if (process.env.ARIA_DEBUG) {
    const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall.name);
    console.log(`[Aria debug] ${model}: ${Date.now() - started}ms, finish=${finishReason}, calls=[${calls}]`);
  }
  return { parts, finishReason, blockReason };
};

/** When switching models mid-answer, replace native tool-call turns with a plain-text summary of the data. */
const carryOverContents = (baseContents, exchanges) => {
  if (!exchanges.length) return [...baseContents];
  const summary = exchanges
    .map((e) => `- ${e.name}(${JSON.stringify(e.args)}) returned: ${JSON.stringify(e.result)}`)
    .join('\n');
  const contents = baseContents.map((c) => ({ ...c, parts: [...c.parts] }));
  const last = contents[contents.length - 1];
  last.parts = [{
    text: `${last.parts.map((p) => p.text || '').join('')}\n\n` +
      '[Business data already retrieved for this question — use it, and only call tools again if more data is needed]\n' +
      summary,
  }];
  return contents;
};

/**
 * Runs the agent loop until the model produces a final text answer.
 * @param {object} options
 * @param {string} options.systemInstruction
 * @param {Array}  options.contents          Gemini-format conversation (role user/model), ending with the user's message.
 * @param {Array}  options.tools             Function declarations.
 * @param {(name:string,args:object)=>Promise<any>} options.executeTool
 * @param {(text:string)=>void} options.onText
 * @param {(name:string,args:object)=>void} [options.onToolCall]
 * @param {()=>void} [options.onReset]  The partial answer streamed so far is discarded (a model failed
 *                                      mid-answer and another attempt starts the answer again).
 * @param {(ms:number)=>void} [options.onWaiting]  Every model is busy; waiting ms before one more try.
 * @param {AbortSignal} [options.signal]
 */
export const runAgent = async ({
  systemInstruction, contents, tools, executeTool, onText, onToolCall, onReset, onWaiting, signal, maxToolRounds = 6,
}) => {
  if (!isGeminiConfigured()) {
    throw new GeminiError('GEMINI_API_KEY is not set', { code: 'AI_NOT_CONFIGURED' });
  }
  const outerSignal = signal ?? new AbortController().signal;
  let models = availableModels();
  let waitedForModel = false;
  let modelIndex = 0;
  const useThinking = true;
  let working = [...contents];
  const exchanges = []; // every tool call and its result, for carrying over to another model
  const toolCalls = [];
  let text = '';

  for (let round = 0; round <= maxToolRounds; round += 1) {
    let turn;
    for (let attempt = 0; ; attempt += 1) {
      const model = models[modelIndex];
      try {
        turn = await streamTurn(model, {
          systemInstruction,
          contents: working,
          tools,
          toolMode: round === maxToolRounds ? 'NONE' : 'AUTO',
          maxOutputTokens: 8192,
        }, {
          signal: outerSignal,
          useThinking,
          onText: (t) => { text += t; onText?.(t); },
        });
        break;
      } catch (error) {
        if (outerSignal.aborted || !(error instanceof GeminiError) || attempt >= 6) throw error;
        if (isThinkingRejection(error) && relaxThinking(model)) continue;
        if (!error.retryable) throw error;
        const canSwitch = modelIndex < models.length - 1;

        if (error.status === 429) coolDown(model, error.retryAfterMs ?? 60_000);
        else if (error.status === 404) coolDown(model, MAX_COOLDOWN_MS);
        else coolDown(model, 30_000);

        if (error.midAnswer) {
          // The retry writes the whole answer again (from the data already fetched).
          text = '';
          onReset?.();
          working = carryOverContents(contents, exchanges);
        }
        if (canSwitch) {
          modelIndex += 1;
          console.warn(`[Aria] ${model} failed (${error.code}: ${error.message.slice(0, 120)}); switching to ${models[modelIndex]}`);
          // Thought signatures are model-specific, so tool turns are re-sent as plain text.
          working = carryOverContents(contents, exchanges);
          continue;
        }
        if (attempt < 2) {
          await sleep(1500 * (attempt + 1), outerSignal);
          continue;
        }
        // Every model failed: wait once for the first one to come off cooldown, then start over.
        const wait = msUntilAModelIsReady();
        if (waitedForModel || wait > MAX_WAIT_FOR_MODEL_MS) throw error;
        waitedForModel = true;
        console.warn(`[Aria] all models busy; retrying in ${Math.round(wait / 1000)}s`);
        onWaiting?.(wait);
        await sleep(wait, outerSignal);
        models = availableModels();
        modelIndex = 0;
        working = carryOverContents(contents, exchanges);
        attempt = -1;
      }
    }

    const calls = turn.parts.filter((p) => p.functionCall);
    if (!calls.length) {
      return {
        text, toolCalls, finishReason: turn.finishReason, blockReason: turn.blockReason, model: models[modelIndex],
      };
    }

    working.push({ role: 'model', parts: turn.parts });
    const responses = await Promise.all(
      calls.map(async ({ functionCall }) => {
        const { name, args = {}, id } = functionCall;
        onToolCall?.(name, args);
        let result;
        try {
          result = await executeTool(name, args);
        } catch (error) {
          result = { error: `Tool failed: ${error.message}` };
        }
        exchanges.push({ name, args, result });
        toolCalls.push({ name, args, ok: !result?.error });
        return { functionResponse: { name, ...(id ? { id } : {}), response: { result } } };
      })
    );
    working.push({ role: 'user', parts: responses });
  }

  return { text, toolCalls, finishReason: 'MAX_ROUNDS', model: models[modelIndex] };
};

/** Single non-streaming completion (used for conversation titles). Prefers the fast "lite" models. */
export const generateText = async ({ prompt, systemInstruction, maxOutputTokens = 256, signal }) => {
  if (!isGeminiConfigured()) return null;
  const models = availableModels().sort((a, b) => Number(/-lite/.test(b)) - Number(/-lite/.test(a)));
  for (const model of models) {
    try {
      const body = buildBody(model, {
        systemInstruction, contents: [{ role: 'user', parts: [{ text: prompt }] }], maxOutputTokens,
      }, true);
      const response = await postToGemini(model, 'generateContent', body, signal ?? new AbortController().signal);
      const data = await response.json();
      const out = (data.candidates?.[0]?.content?.parts ?? [])
        .filter((p) => p.text && !p.thought)
        .map((p) => p.text)
        .join('')
        .trim();
      if (out) return out;
    } catch (error) {
      if (signal?.aborted) return null;
      if (isThinkingRejection(error)) relaxThinking(model);
      if (error instanceof GeminiError && error.status === 429) coolDown(model, error.retryAfterMs ?? 60_000);
      console.warn(`[Aria] title generation with ${model} failed: ${error.message.slice(0, 120)}`);
    }
  }
  return null;
};
