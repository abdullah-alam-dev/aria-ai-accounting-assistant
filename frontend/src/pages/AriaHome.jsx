import React from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { LogOut, Sparkles } from 'lucide-react';
import AriaPage from './AriaPage';
import { getStoredUser, isSignedIn, signOut as endSession } from '@/lib/session';

/** The app's home after sign-in: Aria, full screen, with a slim top bar. */
export default function AriaHome() {
  const navigate = useNavigate();
  if (!isSignedIn()) return <Navigate to="/login" replace />;

  const user = getStoredUser();
  const isDemo = user.is_demo || /@demo\.flowbooks\.example\.com$/.test(user.email || '');
  const signOut = () => {
    endSession();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex h-screen flex-col bg-slate-100">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white">
          <Sparkles className="h-4 w-4" />
        </div>
        <div className="min-w-0 leading-tight">
          <p className="text-sm font-semibold text-slate-900">Aria <span className="font-normal text-slate-500">· AI accounting assistant</span></p>
          <p className="truncate text-xs text-slate-500">{user.company_name || user.email}</p>
        </div>
        {isDemo && (
          <span className="hidden rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 sm:inline">
            Demo company · sample data, deleted after 24 hours
          </span>
        )}
        <button
          type="button"
          onClick={signOut}
          className="ms-auto flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
        >
          <LogOut className="h-4 w-4" />
          <span className="hidden sm:inline">Sign out</span>
        </button>
      </header>
      <main className="min-h-0 flex-1 p-2 sm:p-4">
        <AriaPage />
      </main>
    </div>
  );
}
