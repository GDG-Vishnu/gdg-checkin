import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application error caught by ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="login-page">
          <div className="login-card" role="alert">
            <div className="google-accent-bar" aria-hidden="true">
              <span className="bar-blue" />
              <span className="bar-red" />
              <span className="bar-yellow" />
              <span className="bar-green" />
            </div>
            <div className="login-card-body">
              <span className="status-chip chip-red" style={{ marginBottom: 12 }}>
                Application Error
              </span>
              <h1 className="login-event-name">Something went wrong</h1>
              <p className="login-supporting-text">{this.state.message}</p>
              <div style={{ display: 'flex', gap: 10, width: '100%', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="md3-btn md3-btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => window.location.reload()}
                >
                  Reload Page
                </button>
                <button
                  type="button"
                  className="md3-btn md3-btn-outlined"
                  style={{ flex: 1 }}
                  onClick={() => {
                    window.location.href = '/login';
                  }}
                >
                  Go to Login
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
