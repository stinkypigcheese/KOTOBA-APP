import React from 'react';
import { signOutUser } from '../firebase';
import { clearLastSignedInUid } from '../services/kotobaStore';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  detail: string | null;
  signingOut: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', detail: null, signingOut: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'An unexpected error occurred.';
    let detail: string | null = null;
    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string | null;
      };
      if (parsed && parsed.error) {
        detail = [parsed.operationType, parsed.path, parsed.error].filter(Boolean).join(' · ');
        if (parsed.error.includes('Quota exceeded')) {
          message =
            'Cloud Firestore daily free-tier quota has been reached. Quota resets tomorrow, or you can sign out to keep studying offline in local guest mode.';
        } else if (parsed.error.toLowerCase().includes('permission')) {
          message =
            'Cloud sync permission check failed. Sign out to continue in local mode, or sign back in with your verified Google account.';
        } else {
          message = parsed.error;
        }
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message, detail, signingOut: false };
  }

  componentDidCatch(error: Error) {
    console.error('Kotoba ErrorBoundary caught:', error);
  }

  private handleSignOutAndReload = async () => {
    this.setState({ signingOut: true });
    try {
      clearLastSignedInUid();
      await signOutUser();
    } catch {
      // ignore sign-out errors and still reload
    } finally {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#121315] p-6">
          <div className="max-w-md w-full bg-[#1A1C1F] border border-[#2B2E34] rounded-xl p-6 space-y-4">
            <h1 className="text-lg font-semibold text-[#ECEAE4]">
              Something interrupted your notebook
            </h1>
            <p className="text-sm text-[#9E9B93] leading-relaxed">{this.state.message}</p>
            {this.state.detail && (
              <p className="text-xs text-[#8E8B82] bg-[#141619] border border-[#262930] rounded-lg p-2.5 break-all font-mono">
                {this.state.detail}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#2B5C8A] hover:bg-[#356DA3] text-white transition-colors cursor-pointer"
              >
                Reload Kotoba
              </button>
              <button
                type="button"
                disabled={this.state.signingOut}
                onClick={() => void this.handleSignOutAndReload()}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-[#2B2E34] bg-[#141619] text-[#CFCBC2] hover:text-[#ECEAE4] hover:border-[#3E434C] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {this.state.signingOut ? 'Signing Out...' : 'Sign Out & Use Local Mode'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
