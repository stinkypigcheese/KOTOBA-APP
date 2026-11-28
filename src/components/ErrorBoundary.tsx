import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        if (parsed.error.includes('Quota exceeded')) {
          message =
            'Cloud Firestore daily free-tier quota has been reached. Quota resets tomorrow, or you can sign out to keep studying offline in local guest mode.';
        } else if (parsed.error.toLowerCase().includes('permission')) {
          message =
            'Cloud sync permission check failed. Please sign out and sign back in with your verified Google account.';
        } else {
          message = parsed.error;
        }
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error) {
    console.error('Kotoba ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#121315] p-6">
          <div className="max-w-md w-full bg-[#1A1C1F] border border-[#2B2E34] rounded-xl p-6 space-y-4">
            <h1 className="text-lg font-semibold text-[#ECEAE4]">
              Something interrupted your notebook
            </h1>
            <p className="text-sm text-[#9E9B93] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#2B5C8A] hover:bg-[#356DA3] text-white transition-colors cursor-pointer"
            >
              Reload Kotoba
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
