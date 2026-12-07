// Aria knowledge base: loads backend/knowledge/aria/*.md, splits it into chunks
// by "## " headings and ranks chunks for a query with BM25 (an improved TF-IDF).
// Works for English, Roman Urdu and Urdu-script questions (normalisation,
// stop words and a synonym map below).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KNOWLEDGE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../knowledge/aria'
);
const MAX_CHUNK_CHARS = 1600;
const BM25_K1 = 1.4;
const BM25_B = 0.75;

const STOP_WORDS = new Set(
  (
    // English
    'a an and are as at be by do does for from has have how i in into is it its me my of on or our ' +
    'so that the their them then there these this to was we what when where which who why will with you your ' +
    'please tell show give want need get about also any all just would could should ' +
    // Roman Urdu
    'kaise kaisay kese kya kia hai hain hay ho ka ki ke ko mein mei main se aur kar karen karein karna karte ' +
    'kaun kon mujhe muje mera meri mere apna apni apne ye yeh wo woh hota hoti hote tha thi batao bataen bataein ' +
    'bataiye bataye kahan kab kitna kitni kitne ab bhi tak liye lie raha rahi rahe gaya gayi ' +
    'wala wali wale ji hum ham aap ap tum koi kuch ' +
    // Urdu script
    'کیا کیسے ہے ہیں ہو کا کی کے کو میں سے اور کر کریں کرنا کون مجھے میرا میری میرے یہ وہ تھا تھی تھے ' +
    'بتائیں بتاؤ کہاں کب کتنا کتنی کتنے بھی تک لیے رہا رہی رہے آپ ہم نے پر'
  ).split(' ')
);

// Roman Urdu and Urdu-script query words mapped to the English terms the help
// center is written in. Applied to the QUERY only (deterministic expansion);
// each section's "Keywords:" line covers further phrasings.
const SYNONYMS = {
  // Roman Urdu
  banaye: 'create', banayen: 'create', banaen: 'create', banana: 'create', banate: 'create', banaon: 'create',
  bnaye: 'create', bnana: 'create', banau: 'create',
  bill: 'invoice', bil: 'invoice',
  gahak: 'customer', grahak: 'customer',
  munafa: 'profit', munafe: 'profit', nuksan: 'loss', nuqsan: 'loss', khasara: 'loss',
  paise: 'payment owe', paisay: 'payment owe', paisa: 'payment', raqam: 'amount payment', adaigi: 'payment',
  adayegi: 'payment', wasooli: 'payment received', wasool: 'payment received', qist: 'partial payment',
  baqaya: 'outstanding receivable', baqi: 'outstanding balance', udhaar: 'receivable', udhar: 'receivable',
  khata: 'account', khaata: 'account', khatay: 'account', hisab: 'account calculation', hisaab: 'account calculation',
  maal: 'product', saman: 'product', samaan: 'product', cheez: 'product item', cheezen: 'product item',
  sapplier: 'supplier vendor', karz: 'loan liability', qarz: 'loan liability',
  kharcha: 'expense', kharche: 'expense', kharch: 'expense', akhrajat: 'expense',
  aamdani: 'income', amdani: 'income', bikri: 'sales', farokht: 'sales',
  mahine: 'month', mahina: 'month', saal: 'year', late: 'overdue',
  zaban: 'language', zuban: 'language', jawab: 'answer reply',
  mehfooz: 'secure privacy', galat: 'wrong error', ghalat: 'wrong error', masla: 'error problem', kharabi: 'error',
  sakta: 'can', sakti: 'can', sakte: 'can',
  tafseel: 'details', maloomat: 'details', dikhao: 'show', darj: 'record',
  // Urdu script
  'انوائس': 'invoice', 'انوائسز': 'invoice', 'بل': 'invoice',
  'بنائیں': 'create', 'بنائے': 'create', 'بنانا': 'create', 'بناؤں': 'create', 'بناتے': 'create', 'بنایا': 'create',
  'کسٹمر': 'customer', 'کسٹمرز': 'customer', 'گاہک': 'customer', 'گاہکوں': 'customer',
  'منافع': 'profit', 'نقصان': 'loss', 'خسارہ': 'loss',
  'ادائیگی': 'payment', 'ادائیگیاں': 'payment', 'وصولی': 'payment received', 'پیسے': 'payment owe', 'رقم': 'amount payment',
  'بقایا': 'outstanding receivable', 'باقی': 'outstanding balance', 'ادھار': 'receivable',
  'ٹیکس': 'tax', 'کھاتہ': 'account', 'کھاتے': 'account', 'اکاؤنٹ': 'account', 'اکاؤنٹس': 'account', 'حساب': 'account calculation', 'سکتا': 'can', 'سکتی': 'can', 'سکتے': 'can',
  'رپورٹ': 'report', 'بیلنس': 'balance', 'شیٹ': 'sheet', 'ٹرائل': 'trial',
  'پروڈکٹ': 'product', 'پروڈکٹس': 'product', 'مال': 'product', 'سامان': 'product', 'اشیاء': 'product item',
  'سپلائر': 'supplier vendor', 'وینڈر': 'vendor', 'قرض': 'loan liability', 'بینک': 'bank',
  'خرچ': 'expense', 'خرچہ': 'expense', 'اخراجات': 'expense', 'آمدنی': 'income', 'فروخت': 'sales', 'سیل': 'sales',
  'مہینے': 'month', 'مہینہ': 'month', 'ماہ': 'month', 'سال': 'year',
  'تاخیر': 'overdue', 'لیٹ': 'overdue', 'اوورڈیو': 'overdue',
  'ڈیبٹ': 'debit', 'کریڈٹ': 'credit', 'اندراج': 'entry journal', 'ٹرانزیکشن': 'transaction',
  'ڈیمو': 'demo', 'زبان': 'language', 'اردو': 'urdu', 'پاس': 'password', 'ورڈ': 'password',
  'غلطی': 'error', 'مسئلہ': 'error problem', 'خرابی': 'error', 'رازداری': 'privacy', 'محفوظ': 'secure privacy',
  'رعایت': 'discount', 'ڈسکاؤنٹ': 'discount', 'جزوی': 'partial', 'ڈرافٹ': 'draft', 'منسوخ': 'cancelled',
  'تفصیل': 'details', 'تفصیلات': 'details', 'نمبر': 'number',
};

let chunks = [];
let docFreq = new Map();
let avgLength = 1;

const stem = (word) => {
  if (word.length <= 4) return word;
  for (const suffix of ['ing', 'ies', 'ed', 'es', 's']) {
    if (word.endsWith(suffix) && word.length - suffix.length >= 3) {
      return suffix === 'ies' ? `${word.slice(0, -3)}y` : word.slice(0, -suffix.length);
    }
  }
  return word;
};

// Unicode-normalises text and unifies Arabic/Urdu letter variants, so the same
// Urdu word always gives the same token; diacritics (zer, zabar, ...) are dropped.
const normalize = (text) =>
  String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ہ')
    .replace(/\u0640/g, '');

const words = (text) => normalize(text).replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/[\s-]+/);

export const tokenize = (text) =>
  words(text)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t))
    .map(stem);

// Query tokens plus the English terms their Roman Urdu / Urdu synonyms map to.
export const queryTokens = (query) => {
  const expanded = words(query).map((w) => SYNONYMS[w] || '').join(' ');
  return [...new Set([...tokenize(query), ...tokenize(expanded)])];
};

const splitLongSection = (heading, body) => {
  if (body.length <= MAX_CHUNK_CHARS) return [body];
  const parts = [];
  let current = '';
  for (const paragraph of body.split(/\n(?=\S)/)) {
    if (current && current.length + paragraph.length > MAX_CHUNK_CHARS) {
      parts.push(current.trim());
      current = '';
    }
    current += `${paragraph}\n`;
  }
  if (current.trim()) parts.push(current.trim());
  return parts.map((p, i) => (i === 0 ? p : `(${heading}, continued)\n${p}`));
};

const buildChunks = (fileName, text) => {
  const result = [];
  const sections = text.split(/^## /m).slice(1);
  for (const section of sections) {
    const newline = section.indexOf('\n');
    const heading = section.slice(0, newline).trim();
    const body = section.slice(newline + 1).trim();
    for (const part of splitLongSection(heading, body)) {
      result.push({ source: fileName, heading, text: part });
    }
  }
  return result;
};

export const initializeKnowledgeBase = () => {
  const loaded = [];
  if (fs.existsSync(KNOWLEDGE_DIR)) {
    for (const file of fs.readdirSync(KNOWLEDGE_DIR).filter((f) => f.endsWith('.md')).sort()) {
      loaded.push(...buildChunks(file, fs.readFileSync(path.join(KNOWLEDGE_DIR, file), 'utf8')));
    }
  }

  docFreq = new Map();
  chunks = loaded.map((chunk) => {
    // Headings are strong signals, so they are counted twice.
    const tokens = [...tokenize(chunk.heading), ...tokenize(chunk.heading), ...tokenize(chunk.text)];
    const termFreq = new Map();
    for (const token of tokens) termFreq.set(token, (termFreq.get(token) || 0) + 1);
    for (const token of termFreq.keys()) docFreq.set(token, (docFreq.get(token) || 0) + 1);
    return { ...chunk, termFreq, length: tokens.length };
  });
  avgLength = chunks.reduce((sum, c) => sum + c.length, 0) / Math.max(chunks.length, 1);
  return chunks.length;
};

export const searchKnowledgeBase = (query, { limit = 3, minScore = 1.5 } = {}) => {
  if (!chunks.length) initializeKnowledgeBase();
  const tokens = queryTokens(query);
  if (!tokens.length) return [];

  const total = chunks.length;
  return chunks
    .map((chunk) => {
      let score = 0;
      for (const token of tokens) {
        const tf = chunk.termFreq.get(token);
        if (!tf) continue;
        const df = docFreq.get(token) || 0;
        const idf = Math.log(1 + (total - df + 0.5) / (df + 0.5));
        score += (idf * tf * (BM25_K1 + 1)) /
          (tf + BM25_K1 * (1 - BM25_B + (BM25_B * chunk.length) / avgLength));
      }
      return { heading: chunk.heading, text: chunk.text, score };
    })
    .filter((c) => c.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
};

export const knowledgeBaseSize = () => chunks.length;
