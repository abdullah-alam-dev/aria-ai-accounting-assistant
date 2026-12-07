// Aria's Gemini client: model cascade and recovery, with fetch mocked
// (no network, no API key needed).
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { runAgent, GeminiError } from '../services/aria/geminiClient.js';

const sse = (...chunks) => new Response(chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join(''), {
  status: 200, headers: { 'Content-Type': 'text/event-stream' },
});
const textChunk = (text, finishReason) => ({
  candidates: [{ content: { role: 'model', parts: [{ text }] }, ...(finishReason ? { finishReason } : {}) }],
});
const jsonError = (status, message) => new Response(JSON.stringify({ error: { code: status, message } }), {
  status, headers: { 'Content-Type': 'application/json' },
});

let originalFetch;
let requests;
const env = {};
beforeEach(() => {
  originalFetch = globalThis.fetch;
  requests = [];
  for (const key of ['GEMINI_API_KEY', 'GEMINI_MODEL', 'GEMINI_FALLBACK_MODELS']) env[key] = process.env[key];
  process.env.GEMINI_API_KEY = 'test-key';
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

// Each test uses its own model names, because the client remembers cooldowns.
const useModels = (primary, ...fallbacks) => {
  process.env.GEMINI_MODEL = primary;
  process.env.GEMINI_FALLBACK_MODELS = fallbacks.join(',');
};
const mockFetch = (handler) => {
  globalThis.fetch = async (url, options) => {
    const model = decodeURIComponent(/models\/([^:]+):/.exec(url)[1]);
    requests.push({ model, body: JSON.parse(options.body) });
    return handler(model, requests.length);
  };
};
const baseRequest = () => ({
  systemInstruction: 'test',
  contents: [{ role: 'user', parts: [{ text: 'Hi' }] }],
  tools: [],
  executeTool: async () => ({}),
});

describe('runAgent model cascade', () => {
  it('discards a half-written answer and lets the fallback model answer when a model fails mid-stream', async () => {
    useModels('test-a1', 'test-a2');
    mockFetch((model) => (model === 'test-a1'
      ? sse(textChunk('Your sales this mo'), { error: { code: 503, message: 'This model is currently experiencing high demand.' } })
      : sse(textChunk('Your sales this month are '), textChunk('PKR 127,200.00.', 'STOP'))));

    const streamed = [];
    let resets = 0;
    const result = await runAgent({
      ...baseRequest(),
      onText: (t) => streamed.push(t),
      onReset: () => { resets += 1; streamed.length = 0; },
    });

    assert.equal(resets, 1);
    assert.equal(streamed.join(''), 'Your sales this month are PKR 127,200.00.');
    assert.equal(result.text, 'Your sales this month are PKR 127,200.00.');
    assert.equal(result.model, 'test-a2');
  });

  it('falls back to the next model on 429 before anything was written (no reset)', async () => {
    useModels('test-b1', 'test-b2');
    mockFetch((model) => (model === 'test-b1' ? jsonError(429, 'Resource exhausted') : sse(textChunk('Done.', 'STOP'))));
    let resets = 0;
    const result = await runAgent({ ...baseRequest(), onText: () => {}, onReset: () => { resets += 1; } });
    assert.equal(result.text, 'Done.');
    assert.equal(result.model, 'test-b2');
    assert.equal(resets, 0);
  });

  it('does not retry a rejected API key', async () => {
    useModels('test-c1', 'test-c2');
    mockFetch(() => jsonError(400, 'API key not valid. Please pass a valid API key.'));
    await assert.rejects(
      runAgent({ ...baseRequest(), onText: () => {} }),
      (error) => error instanceof GeminiError && error.code === 'AI_BAD_KEY'
    );
    assert.equal(requests.length, 1);
  });

  it('runs tools and sends their results back to the model', async () => {
    useModels('test-d1');
    mockFetch((model, n) => (n === 1
      ? sse({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_business_overview', args: {} } }] }, finishReason: 'STOP' }] })
      : sse(textChunk('You have 6 customers.', 'STOP'))));
    const calls = [];
    const result = await runAgent({
      ...baseRequest(),
      executeTool: async (name) => { calls.push(name); return { customers: { total: 6 } }; },
      onText: () => {},
    });
    assert.deepEqual(calls, ['get_business_overview']);
    assert.equal(result.text, 'You have 6 customers.');
    const followUp = requests[1].body.contents.at(-1).parts[0].functionResponse;
    assert.equal(followUp.name, 'get_business_overview');
    assert.deepEqual(followUp.response.result, { customers: { total: 6 } });
  });
});

describe('runAgent when every model is rate limited', () => {
  it('waits once for the first model to come off cooldown and then answers', async () => {
    useModels('test-e1', 'test-e2');
    const rateLimited = () => new Response(JSON.stringify({
      error: { code: 429, message: 'Quota exceeded', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '1s' }] },
    }), { status: 429, headers: { 'Content-Type': 'application/json' } });
    mockFetch((model, n) => (n <= 3 ? rateLimited() : sse(textChunk('Recovered.', 'STOP'))));
    const waits = [];
    const result = await runAgent({ ...baseRequest(), onText: () => {}, onWaiting: (ms) => waits.push(ms) });
    assert.equal(result.text, 'Recovered.');
    assert.equal(waits.length, 1);
    assert.ok(waits[0] > 0 && waits[0] <= 5000);
  });
});
