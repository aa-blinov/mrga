import { Component, type ErrorInfo, type ReactNode } from 'react'

export interface ErrorBoundaryProps {
  scope?: 'app' | 'pane'
  resetKey?: string | number | null
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { error: null }

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[mrga:${this.props.scope ?? 'app'}] render error:`, error, info.componentStack)
  }

  public componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null })
    }
  }

  private handleReset = (): void => {
    this.setState({ error: null })
  }

  private handleReload = (): void => {
    window.location.reload()
  }

  public render(): ReactNode {
    if (!this.state.error) {
      return this.props.children
    }

    const isApp = (this.props.scope ?? 'app') === 'app'
    const message = this.state.error.message || 'An unexpected rendering error occurred.'

    return (
      <div className={isApp ? 'mrga-auth-gate' : 'mrga-thread-empty'} role="alert">
        <div className="mrga-state-card">
          <h2>{isApp ? 'Something went wrong' : 'Could not display this thread'}</h2>
          <p>{message}</p>
          <div className="mrga-state-actions">
            <button type="button" className="mrga-btn mrga-btn-accent" onClick={this.handleReset}>
              Try again
            </button>
            {isApp && (
              <button type="button" className="mrga-btn" onClick={this.handleReload}>
                Reload app
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }
}
