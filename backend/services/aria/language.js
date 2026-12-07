// Detects whether a message is written in English, Roman Urdu or Urdu script,
// so Aria can be told explicitly which language register to answer in.

const ARABIC_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const LATIN_LETTERS = /[A-Za-z]/g;

// Common Roman Urdu words. Words that are also ordinary English words
// (e.g. "main", "to", "the", "par") are deliberately left out.
const ROMAN_URDU_WORDS = new Set([
  'hai', 'hain', 'hay', 'hy', 'ho', 'hoga', 'hogi', 'hoge', 'tha', 'thi', 'thay',
  'kya', 'kia', 'kyun', 'kyu', 'kyon', 'kaise', 'kese', 'kaisay', 'kesay', 'kaisa', 'kesa',
  'kitna', 'kitni', 'kitne', 'kitnay', 'kab', 'kahan', 'kidhar', 'kaun', 'kon', 'konsa', 'konsi', 'kis', 'kisne', 'kisi',
  'mujhe', 'mujhy', 'muje', 'mjhe', 'mera', 'meri', 'mere', 'meray', 'hamara', 'hamari', 'humara', 'humari',
  'aap', 'ap', 'apna', 'apni', 'apne', 'tum', 'tumhara', 'unka', 'unki', 'uska', 'uski', 'iska', 'iski',
  'ka', 'ki', 'ke', 'ko', 'se', 'sy', 'mein', 'mai', 'mei', 'pe', 'tak', 'wala', 'wali', 'walay', 'waly',
  'nahi', 'nahin', 'nai', 'nhi', 'haan', 'han', 'jee', 'ji', 'acha', 'achha', 'theek', 'thik',
  'batao', 'btao', 'bataen', 'batain', 'bataiye', 'bataye', 'dikhao', 'dikhaen', 'dikhayen', 'dikha', 'samjhao', 'samjha',
  'karo', 'karna', 'krna', 'karen', 'karein', 'kren', 'kar', 'kr', 'kiya', 'kiye', 'raha', 'rahi', 'rahe', 'rha', 'rhi',
  'chahiye', 'chahye', 'chaiye', 'chahta', 'chahti', 'hun', 'hoon', 'sakta', 'sakti', 'sakte',
  'abhi', 'aaj', 'kal', 'pichle', 'pichla', 'pichhle', 'agle', 'agla', 'mahine', 'mahina', 'saal', 'hafte', 'hafta',
  'sab', 'sabse', 'sab', 'zyada', 'ziada', 'zyda', 'kam', 'bohat', 'bahut', 'boht', 'thora', 'thoda',
  'yeh', 'ye', 'woh', 'wo', 'aur', 'ya', 'lekin', 'magar', 'agar', 'bhi', 'phir', 'fir',
  'shukriya', 'meharbani', 'salam', 'assalam', 'assalamualaikum', 'aoa', 'bhai', 'janab',
  'paisa', 'paise', 'paisay', 'rupay', 'rupaye', 'baqi', 'baki', 'baqaya', 'udhaar', 'udhar', 'wapis',
  'banaon', 'banaun', 'banaye', 'banayen', 'banana', 'banao', 'dekhna', 'dekho', 'dekhen', 'naya', 'nayi', 'naye',
  'gahak', 'grahak', 'munafa', 'nuksan', 'nuqsan', 'hisaab', 'hisab', 'khata', 'khaata',
]);

export const LANGUAGES = {
  english: 'English',
  roman_urdu: 'Roman Urdu (Urdu written in Latin/English letters)',
  urdu: 'Urdu script (اردو)',
};

/**
 * @returns {'english'|'roman_urdu'|'urdu'|null} null when the message has no
 *          usable letters (e.g. "123" or "?"), so the caller can fall back.
 */
export const detectLanguage = (text = '') => {
  const arabic = (text.match(ARABIC_SCRIPT) || []).length;
  const latin = (text.match(LATIN_LETTERS) || []).length;
  if (arabic === 0 && latin === 0) return null;
  if (arabic >= latin * 0.5) return 'urdu';

  const words = text.toLowerCase().match(/[a-z]+/g) || [];
  if (!words.length) return null;
  const hits = words.filter((w) => ROMAN_URDU_WORDS.has(w)).length;
  const ratio = hits / words.length;

  if (hits >= 2 && ratio >= 0.15) return 'roman_urdu';
  if (hits >= 1 && (words.length <= 3 || ratio >= 0.3)) return 'roman_urdu';
  return 'english';
};

/** Detects the language, falling back to earlier user messages for messages like "ok" or "2024". */
export const resolveLanguage = (message, previousUserMessages = []) => {
  const direct = detectLanguage(message);
  if (direct && !(direct === 'english' && message.trim().split(/\s+/).length <= 2)) return direct;
  for (const previous of [...previousUserMessages].reverse()) {
    const lang = detectLanguage(previous);
    if (lang) return lang;
  }
  return direct || 'english';
};
