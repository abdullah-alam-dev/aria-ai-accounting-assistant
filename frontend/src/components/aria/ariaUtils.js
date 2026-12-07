// Shared helpers for the Aria chat UI.

const URDU_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** True when most letters in the text are Urdu/Arabic script (used for right-to-left layout and the Urdu font). */
export const isUrduScript = (text) => {
  const letters = String(text || '').replace(/[\s\d\p{P}\p{S}]/gu, '');
  if (!letters) return false;
  const urdu = [...letters].filter((c) => URDU_SCRIPT.test(c)).length;
  return urdu / letters.length > 0.3;
};

export const MAX_MESSAGE_LENGTH = 4000;

/** Starter questions shown in an empty chat. */
export const SUGGESTIONS = [
  { label: 'How is my business doing this month?', text: 'How is my business doing this month compared to last month?' },
  { label: 'Which invoices are overdue?', text: 'Which invoices are overdue right now, and who owes me the most?' },
  { label: 'Profit & loss this year', text: 'Show my profit and loss for this fiscal year.' },
  { label: 'What are my best-selling products?', text: 'What are my best-selling products by revenue?' },
  { label: 'Pichle mahine ka profit kitna tha?', text: 'Pichle mahine ka profit kitna tha?' },
  { label: 'کن کسٹمرز نے پیسے دینے ہیں؟', text: 'کن کسٹمرز نے مجھے پیسے دینے ہیں؟' },
];
