import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error('renderer boundary', error)
  }

  render() {
    if (!this.state.error) {
      return this.props.children
    }

    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: 'rgba(12, 12, 12, 0.92)',
          color: '#f4f0e8',
          fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
        }}
      >
        <div
          style={{
            maxWidth: 760,
            width: '100%',
            borderRadius: 20,
            border: '1px solid rgba(217, 119, 87, 0.35)',
            background: 'rgba(36, 36, 34, 0.96)',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.35)',
            padding: 20,
          }}
        >
          <div style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#d97757', fontWeight: 700 }}>
            Renderer Crash
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, marginTop: 10 }}>
            Orbit failed to render.
          </div>
          <pre
            style={{
              marginTop: 14,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              lineHeight: 1.6,
              fontSize: 13,
              color: '#d8d3c8',
            }}
          >
            {this.state.error.stack || this.state.error.message}
          </pre>
        </div>
      </div>
    )
  }
}

window.addEventListener('error', (event) => {
  console.error('renderer error', event.error || event.message)
})

window.addEventListener('unhandledrejection', (event) => {
  console.error('renderer rejection', event.reason)
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>
)
