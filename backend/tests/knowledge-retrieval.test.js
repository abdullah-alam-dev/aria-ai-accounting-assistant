// Offline retrieval evaluation for Aria's help center (no API calls): each
// question (English, Roman Urdu or Urdu script) must retrieve the section that
// answers it within the top 3 results, exactly as the chat endpoint searches.
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { initializeKnowledgeBase, searchKnowledgeBase } from '../services/aria/knowledgeBase.js';

const CASES = [
  // English
  ['How do I create an invoice?', 'How to create an invoice'],
  ['What can Aria do?', 'What Aria can do'],
  ['Can you create an invoice for me?', 'What Aria cannot do (limits)'],
  ['How do I record a partial payment from a customer?', 'How to record a payment against an invoice (including partial payments)'],
  ['How is the invoice total calculated with discount and tax?', 'How invoice totals, discounts and tax are calculated'],
  ['What does draft status mean and can I cancel an invoice?', 'Invoice statuses and how they change'],
  ['When does an invoice become overdue?', 'Overdue invoices'],
  ['How do I add a new account to the chart of accounts?', 'How to create an account in the chart of accounts'],
  ['What is an opening balance?', 'Opening balances and subaccounts'],
  ['Why can I not delete an account?', 'Deleting or deactivating an account'],
  ['How do I add a customer?', 'How to add a customer'],
  ['Which accounts do I need before my first invoice?', 'Before your first invoice: required accounts'],
  ['Which side is a debit for an expense account?', 'Debits and credits by account type'],
  ['What is double entry bookkeeping?', 'Double-entry bookkeeping'],
  ['What is the difference between accrual and cash accounting?', 'Accrual vs cash accounting'],
  ['How does sales tax work?', 'Sales tax basics'],
  ['How do I read the balance sheet?', 'Balance sheet report'],
  ['What does the trial balance show?', 'Trial balance report'],
  ['Explain the receivables aging report', 'Accounts receivable aging report'],
  ['What is in the demo company?', 'The demo company'],
  ['Is my data private from other companies?', 'Privacy and data security'],
  ['Which languages does Aria speak?', 'Languages: English, Roman Urdu and Urdu'],
  ['Where are my old chats saved?', 'Conversations, history and titles'],
  ['Aria says the AI service is busy', 'Troubleshooting Aria errors'],
  ['Account not found: Accounts Receivable error', 'Troubleshooting posting errors in the books'],
  ['I forgot my password and cannot log in', 'Troubleshooting sign-in problems'],
  ['What is gross profit?', 'Cost of goods sold and gross profit'],
  ['How do I record an expense?', 'Expenses and journal entries'],
  // Roman Urdu
  ['invoice kaise banaye', 'How to create an invoice'],
  ['payment kaise record karen', 'How to record a payment against an invoice (including partial payments)'],
  ['naya account kaise banaye chart of accounts mein', 'How to create an account in the chart of accounts'],
  ['munafa aur nuksan ki report kya hoti hai', 'Profit and loss report (income statement)'],
  ['kis ne paise dene hain aur kitne din late hain', 'Accounts receivable aging report'],
  ['tax ka hisab kaise hota hai invoice par', 'How invoice totals, discounts and tax are calculated'],
  ['aria kya kar sakti hai', 'What Aria can do'],
  ['demo company kya hai', 'The demo company'],
  ['naam jama kya hota hai', 'Debits and credits by account type'],
  // Urdu script
  ['انوائس کیسے بنائیں؟', 'How to create an invoice'],
  ['منافع اور نقصان کی رپورٹ کیسے پڑھیں؟', 'Profit and loss report (income statement)'],
  ['بیلنس شیٹ کیا ہوتی ہے؟', 'Balance sheet report'],
  ['جزوی ادائیگی کیسے درج کریں؟', 'How to record a payment against an invoice (including partial payments)'],
  ['سیلز ٹیکس کیا ہے؟', 'Sales tax basics'],
  ['کیا میرا ڈیٹا محفوظ ہے؟', 'Privacy and data security'],
];

describe('help-center retrieval (top 3)', () => {
  before(() => initializeKnowledgeBase());

  const misses = [];
  for (const [question, expected] of CASES) {
    it(question, () => {
      const top = searchKnowledgeBase(question, { limit: 3 }).map((r) => r.heading);
      if (!top.includes(expected)) misses.push(question);
      assert.ok(top.includes(expected), `expected "${expected}" in top 3, got: ${top.join(' | ') || '(none)'}`);
    });
  }

  it('hit rate', () => {
    const rate = ((CASES.length - misses.length) / CASES.length) * 100;
    console.log(`[retrieval] ${CASES.length - misses.length}/${CASES.length} questions hit the right section in the top 3 (${rate.toFixed(1)}%)`);
    assert.equal(misses.length, 0);
  });
});
