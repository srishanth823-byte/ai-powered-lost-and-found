import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && parsed.error) {
        readable = `Database access error (${parsed.operationType || 'operation'} on ${parsed.path || 'record'}): ${parsed.error}`;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F5F7] dark:bg-[#0B0B0D] flex items-center justify-center p-6">
          <div className="max-w-lg w-full apple-card rounded-[24px] p-8">
            <div className="w-11 h-11 rounded-2xl bg-[#FFF2F2] dark:bg-[#FF453A]/15 border border-[#FECACA] dark:border-[#FF453A]/30 text-[#B91C1C] dark:text-[#FF6961] flex items-center justify-center mb-5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#86868B] dark:text-[#98989D] mb-2">
              System Notice
            </p>
            <h1 className="text-xl font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] mb-2">
              Something went wrong
            </h1>
            <p className="text-sm text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed mb-6 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="apple-btn apple-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0071E3] text-white text-sm font-medium hover:bg-[#0077ED] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 btn-icon" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
