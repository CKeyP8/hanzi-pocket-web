/**
 * Hanzi Pocket — Cloudflare Workers AI (Qwen) Relay
 *
 * Endpoints:
 *   POST /translate       — English <-> Simplified Chinese translation + Pinyin for Daily Sentences
 *   POST /check-sentence  — Grades Word Soup (5/6-word pool, W/L win rule, 4-part feedback)
 *   GET  /health          — Quick status check
 */

const FALLBACK_MODELS = [
  '@cf/qwen/qwen3-30b-a3b-fp8',
  '@cf/qwen/qwen3.8-27b',
  '@cf/qwen/qwen2.5-coder-32b-instruct',
  '@cf/meta/llama-3.1-8b-instruct-fast'
];

const MAX_BODY_BYTES = 4096;
const MAX_TEXT_CHARS = 240;

const ipWindow = new Map();

function dayStamp() {
  return new Date().toISOString().slice(0, 10);
}

function checkRateLimit(ip, limit) {
  const today = dayStamp();
  const key = `${today}:${ip}`;
  const count = ipWindow.get(key) || 0;
  if (count >= limit) return false;
  ipWindow.set(key, count + 1);
  if (ipWindow.size > 2000) {
    for (const k of ipWindow.keys()) {
      if (!k.startsWith(today)) ipWindow.delete(k);
    }
  }
  return true;
}

function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function corsHeaders(origin, allowed) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Pocket-Token',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
  if (origin && allowed.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
  });
}

function extractJsonObject(rawText) {
  const cleaned = String(rawText || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Model did not return valid JSON.');
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

async function runQwen(env, systemPrompt, userPrompt) {
  if (!env.AI) throw new Error('Workers AI binding (AI) is not configured.');
  const models = [env.QWEN_MODEL, ...FALLBACK_MODELS].filter((v, i, arr) => v && arr.indexOf(v) === i);
  let lastError;
  for (const model of models) {
    try {
      const result = await env.AI.run(model, {
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt + '\n/no_think' }
        ],
        temperature: 0.2,
        max_tokens: 900
      });
      const rawContent =
        typeof result === 'string'
          ? result
          : result?.response ?? result?.choices?.[0]?.message?.content ?? '';
      const content = typeof rawContent === 'string' ? rawContent : JSON.stringify(rawContent);
      if (content && content.includes('{')) return { content, model };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Qwen model request failed.');
}

async function handleTranslate(body, env) {
  const text = String(body?.text || '').trim();
  if (!text || text.length > MAX_TEXT_CHARS) {
    return { status: 400, payload: { error: `Enter a sentence between 1 and ${MAX_TEXT_CHARS} characters.` } };
  }
  const hasHan = /\p{Script=Han}/u.test(text);
  const direction = body?.direction === 'en-to-zh' || body?.direction === 'zh-to-en'
    ? body.direction
    : (hasHan ? 'zh-to-en' : 'en-to-zh');

  const system = [
    'You are an accurate Mandarin Chinese (Simplified) and English translator for a Chinese language learning app.',
    'Always respond with ONLY a raw JSON object containing exact keys: "english", "chinese", "pinyin".',
    'Rules:',
    '- "chinese": natural Simplified Chinese sentence.',
    '- "pinyin": accurate Hanyu Pinyin with tone marks (e.g. "Wǒ xiǎng hē rè chá.").',
    '- "english": clear, natural English sentence.',
    '- No extra commentary, no markdown outside the JSON object.'
  ].join('\n');

  const user = direction === 'zh-to-en'
    ? `Translate this Simplified Chinese sentence into natural English and provide tone-marked pinyin:\n${text}`
    : `Translate this English sentence into natural Simplified Chinese and provide tone-marked pinyin:\n${text}`;

  const { content, model } = await runQwen(env, system, user);
  const parsed = extractJsonObject(content);
  return {
    status: 200,
    payload: {
      english: String(parsed.english || (direction === 'en-to-zh' ? text : '')).trim(),
      chinese: String(parsed.chinese || (direction === 'zh-to-en' ? text : '')).trim(),
      pinyin: String(parsed.pinyin || '').trim(),
      model
    }
  };
}

async function handleCheckSentence(body, env) {
  const sentence = String(body?.sentence || '').trim();
  if (!sentence || sentence.length > MAX_TEXT_CHARS) {
    return { status: 400, payload: { error: `Enter a Chinese sentence between 1 and ${MAX_TEXT_CHARS} characters.` } };
  }
  // Support unified `poolWords` (v3.4) as well as legacy `standardWords`
  const poolWords = Array.isArray(body?.poolWords)
    ? body.poolWords.slice(0, 8)
    : (Array.isArray(body?.standardWords) ? body.standardWords.slice(0, 8) : []);
  const difficulty = Math.max(1, Math.min(3, Number(body?.difficulty) || 1));
  const minRequired = Math.max(1, Math.min(poolWords.length || 4, Number(body?.minRequired) || (difficulty === 3 ? 4 : difficulty === 2 ? 3 : 2)));
  const rule = body?.rule && typeof body.rule === 'object' ? body.rule : { kind: 'free' };
  const hskLevel = Math.max(1, Math.min(5, Number(body?.hskLevel) || 2));

  const system = [
    'You are a friendly, honest Mandarin Chinese tutor grading a "Word Soup" sentence-building challenge.',
    'Respond with ONLY a raw JSON object containing these EXACT keys:',
    '{',
    '  "won": boolean,',
    '  "usedWords": array of Simplified Chinese word strings from the pool that the learner used accurately,',
    '  "ruleFollowed": boolean or null (null when grammar requirement is "free"),',
    '  "userTranslation": faithful English translation of what the learner ACTUALLY wrote (even if slightly awkward),',
    '  "correctedChinese": natural, polished Simplified Chinese version of the learner’s sentence,',
    '  "correctedPinyin": accurate tone-marked Hanyu Pinyin for correctedChinese,',
    '  "correctedEnglish": natural English translation of correctedChinese,',
    '  "advice": 1 to 3 short, clear sentences in plain English explaining grammar tweaks, word usage, or why it worked well',
    '}',
    'Win / Loss rules:',
    `- The learner WINS ("won": true) ONLY if: (1) their sentence is understandable Mandarin, (2) they accurately used AT LEAST ${minRequired} distinct words from the provided word pool (listed in usedWords), AND (3) if a grammar connector or structure was required, they used it properly.`,
    '- Otherwise "won" MUST be false.',
    '- Always write userTranslation, correctedEnglish, and advice in clear English. Never put markdown outside the JSON.'
  ].join('\n');

  const formatWord = w => `${String(w?.hanzi || '').trim()} (${String(w?.pinyin || '').trim()} — ${String(w?.en || '').trim()})`;
  const ruleLine = rule.kind === 'free'
    ? 'Grammar requirement: None (open round — any natural Chinese sentence is welcome).'
    : `Grammar requirement (HSK ${hskLevel} ${rule.kind}): ${rule.title} (${rule.pinyin || ''}) — ${rule.meaning || ''}`;

  const user = [
    `Learner's Chinese sentence: ${sentence}`,
    `Difficulty level: ${difficulty}/3 (HSK ${hskLevel}) — minimum pool words required to WIN: ${minRequired} out of ${poolWords.length}`,
    `Word pool: ${poolWords.map(formatWord).join('; ') || 'None'}`,
    ruleLine
  ].join('\n');

  const { content, model } = await runQwen(env, system, user);
  const parsed = extractJsonObject(content);

  const usedWords = Array.isArray(parsed.usedWords)
    ? [...new Set(parsed.usedWords.map(v => String(v).trim()).filter(Boolean))]
    : [];
  const ruleFollowed = rule.kind === 'free' ? null : Boolean(parsed.ruleFollowed);
  const meetsWordGoal = usedWords.length >= minRequired;
  const meetsRuleGoal = rule.kind === 'free' ? true : ruleFollowed === true;
  const won = Boolean(parsed.won) && meetsWordGoal && meetsRuleGoal;

  return {
    status: 200,
    payload: {
      won,
      usedWords,
      minRequired,
      poolSize: poolWords.length,
      ruleFollowed,
      userTranslation: String(parsed.userTranslation || '').trim(),
      correctedChinese: String(parsed.correctedChinese || sentence).trim(),
      correctedPinyin: String(parsed.correctedPinyin || '').trim(),
      correctedEnglish: String(parsed.correctedEnglish || '').trim(),
      advice: String(parsed.advice || 'Keep practicing with your saved words!').trim(),
      model
    }
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const allowed = allowedOrigins(env);
    const headers = corsHeaders(origin, allowed);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === '/health' && request.method === 'GET') {
      return json({ ok: true, service: 'hanzi-pocket-ai', model: env.QWEN_MODEL || FALLBACK_MODELS[0] }, 200, headers);
    }

    if (origin && allowed.length && !allowed.includes(origin)) {
      return json({ error: 'Origin not allowed.' }, 403, headers);
    }

    if (env.APP_TOKEN && request.headers.get('X-Pocket-Token') !== env.APP_TOKEN) {
      return json({ error: 'Unauthorized request.' }, 401, headers);
    }

    if (request.method !== 'POST') {
      return json({ error: 'Method not allowed.' }, 405, headers);
    }

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const dailyLimit = Math.max(10, Number(env.DAILY_LIMIT_PER_IP) || 60);
    if (!checkRateLimit(ip, dailyLimit)) {
      return json({ error: 'Daily shared AI check limit reached. Your sentences stay safe in your waiting pool until tomorrow.' }, 429, headers);
    }

    const contentLength = Number(request.headers.get('Content-Length') || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return json({ error: 'Request too large.' }, 413, headers);
    }

    let body;
    try {
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return json({ error: 'Request too large.' }, 413, headers);
      body = JSON.parse(raw);
    } catch {
      return json({ error: 'Invalid JSON body.' }, 400, headers);
    }

    try {
      if (url.pathname === '/translate') {
        const res = await handleTranslate(body, env);
        return json(res.payload, res.status, headers);
      }
      if (url.pathname === '/check-sentence') {
        const res = await handleCheckSentence(body, env);
        return json(res.payload, res.status, headers);
      }
      return json({ error: 'Unknown route.' }, 404, headers);
    } catch (error) {
      return json({ error: 'AI service is temporarily busy. Please try again in a moment.' }, 502, headers);
    }
  }
};
