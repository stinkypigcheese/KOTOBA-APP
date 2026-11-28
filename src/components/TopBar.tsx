import type { User } from 'firebase/auth';
import type { ActiveView } from '../types/kotoba';

interface TopBarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function TopBar({
  activeView,
  onSelectView,
  user,
  authLoading,
  onSignIn,
  onSignOut,
}: TopBarProps) {
  const navLinkClass = (isActive: boolean) =>
    `whitespace-nowrap shrink-0 text-sm font-medium pb-0.5 transition-colors duration-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6CA0DC] rounded-sm ${
      isActive
        ? 'text-[#ECEAE4] border-b-2 border-[#6CA0DC]'
        : 'text-[#9E9B93] hover:text-[#ECEAE4] border-b-2 border-transparent'
    }`;

  return (
    <header className="sticky top-0 z-30 bg-[#121315]/95 backdrop-blur-sm border-b border-[#2B2E34]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectView('notes');
          }}
          className="text-lg font-semibold tracking-tight text-[#ECEAE4] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6CA0DC] rounded-sm"
        >
          Kotoba
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Primary navigation" className="flex items-center gap-5 sm:gap-6">
          <button
            type="button"
            onClick={() => onSelectView('notes')}
            aria-current={activeView === 'notes' ? 'page' : undefined}
            className={navLinkClass(activeView === 'notes')}
          >
            Notes
          </button>
          <button
            type="button"
            onClick={() => onSelectView('flashcards')}
            aria-current={activeView === 'flashcards' ? 'page' : undefined}
            className={navLinkClass(activeView === 'flashcards')}
          >
            Flashcards
          </button>
        </nav>

        {/* Zone 3: Cloud Sync Auth action */}
        <div className="flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              disabled={authLoading}
              title={user.email ?? 'Signed in with Google'}
              className="px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg border border-[#2B2E34] bg-[#1A1C1F] text-[#CFCBC2] hover:border-[#3E434C] hover:text-[#ECEAE4] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6CA0DC]"
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg bg-[#2B5C8A] hover:bg-[#356DA3] text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#6CA0DC] focus-visible:ring-offset-[#121315]"
            >
              {authLoading ? 'Signing In...' : 'Sign In'}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
