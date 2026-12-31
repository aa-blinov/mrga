export interface AuthGateProps {
  signingIn: boolean
  onSignIn: () => void
  onRetry: () => void
}

export function AuthGate({ signingIn, onSignIn, onRetry }: AuthGateProps) {
  return (
    <div className="mrga-auth-gate">
      <div className="mrga-state-card mrga-auth-card">
        <h2>Sign in to use Old Reddit</h2>
        <p>
          Reddit requires an active session to serve old.reddit.com. MRGA (Misha&apos;s Reddit
          Great Again) never falls back to the cluttered new feed automatically: sign in once to
          load the dense split-pane feed, your subscriptions, and collapsible comment threads.
        </p>
        <p className="mrga-field-help">
          Your session cookies stay strictly inside this app partition. Sign-in opens Reddit&apos;s
          standard login page and returns straight to old.reddit.com once complete.
        </p>
        <div className="mrga-state-actions">
          <button type="button" className="mrga-btn" onClick={onRetry}>
            Retry Old Reddit
          </button>
          <button
            type="button"
            className="mrga-btn mrga-btn-accent"
            disabled={signingIn}
            onClick={onSignIn}
          >
            {signingIn ? 'Opening Reddit sign-in...' : 'Sign in with Reddit'}
          </button>
        </div>
      </div>
    </div>
  )
}
