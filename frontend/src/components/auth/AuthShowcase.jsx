import React from 'react';
import { Languages, LineChart, MessageSquareText, ShieldCheck, Sparkles } from 'lucide-react';

const FEATURES = [
  { icon: MessageSquareText, text: 'Ask about invoices, customers, sales and reports in plain language' },
  { icon: LineChart, text: 'Every figure comes from a live, double-entry ledger, never a guess' },
  { icon: Languages, text: 'Replies in English, Roman Urdu or اردو, whichever you write in' },
  { icon: ShieldCheck, text: 'Read-only and tenant-isolated: Aria only ever sees your own books' },
];

const EXAMPLE = [
  ['user', 'Which customers owe me the most?'],
  ['aria', 'Ali Traders owes PKR 359,580, of which PKR 155,440 is 100 days overdue (INV-0002).'],
];

/** Left-hand panel of the login and register pages: what Aria is. */
export default function AuthShowcase() {
  return (
    <div className="relative hidden flex-col justify-between bg-gradient-to-br from-blue-700 via-indigo-700 to-indigo-900 p-8 text-white lg:col-span-7 lg:flex">
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/15 backdrop-blur-sm">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xl font-bold">Aria</p>
            <p className="text-xs text-blue-100">AI accounting assistant</p>
          </div>
        </div>
        <div className="max-w-xl">
          <h2 className="text-3xl font-bold leading-tight">Talk to your books.</h2>
          <p className="mt-3 text-base leading-relaxed text-blue-100">
            Aria is an AI accountant that answers questions about your business by reading your live ledger, does the
            maths, and replies with real numbers.
          </p>
        </div>
        <ul className="space-y-3">
          {FEATURES.map((feature) => (
            <li key={feature.text} className="flex items-start gap-3 text-sm text-blue-50">
              <feature.icon className="mt-0.5 h-4 w-4 shrink-0 text-blue-200" />
              <span dir="auto">{feature.text}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-8 max-w-xl space-y-2 rounded-xl border border-white/15 bg-white/10 p-4 text-sm backdrop-blur-sm">
        {EXAMPLE.map(([who, text]) => (
          <p key={who} className={who === 'user' ? 'text-blue-100' : 'text-white'}>
            <span className="font-semibold">{who === 'user' ? 'You' : 'Aria'} › </span>
            {text}
          </p>
        ))}
        <p className="pt-1 text-[11px] text-blue-200">Example from the demo company</p>
      </div>
    </div>
  );
}
