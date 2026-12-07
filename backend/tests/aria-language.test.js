// Aria's reply-language detection (English / Roman Urdu / Urdu script).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { detectLanguage, resolveLanguage } from '../services/aria/language.js';

describe('detectLanguage', () => {
  const cases = [
    ['How is my business doing this month?', 'english'],
    ['Show me the details of INV-0002.', 'english'],
    ['Which invoices from Ali Traders are overdue?', 'english'],
    ['Draft a reminder for Haider Electronics, ok?', 'english'],
    ['What do I owe Karachi Toner House?', 'english'],
    ['Can you show sales by month for the last 6 months?', 'english'],
    ['pichle mahine ka profit kitna tha?', 'roman_urdu'],
    ['mujhe overdue invoices dikhao', 'roman_urdu'],
    ['Ali Traders ka balance kya hai', 'roman_urdu'],
    ['کن کسٹمرز نے مجھے پیسے دینے ہیں؟', 'urdu'],
    ['INV-0004 کی تفصیل بتائیں', 'urdu'],
  ];
  for (const [text, expected] of cases) {
    it(`${expected}: ${text}`, () => assert.equal(detectLanguage(text), expected));
  }
  it('returns null when there are no letters', () => assert.equal(detectLanguage('2026?'), null));
});

describe('resolveLanguage', () => {
  it('keeps the previous language for very short replies', () => {
    assert.equal(resolveLanguage('ok', ['pichle mahine ka profit kitna tha?']), 'roman_urdu');
    assert.equal(resolveLanguage('2025', ['کن کسٹمرز نے پیسے دینے ہیں؟']), 'urdu');
  });
  it('switches immediately when the new message is clearly in another language', () => {
    assert.equal(resolveLanguage('Now in English: what is my total outstanding receivable?', ['pichle mahine ka profit kitna tha?']), 'english');
  });
});
