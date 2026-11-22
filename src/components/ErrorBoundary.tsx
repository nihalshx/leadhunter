import { Component, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button, Card, CardBody } from '@/components/ui'

/** If a screen crashes, show a friendly message instead of a blank window. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  componentDidCatch(error: Error, info?: { componentStack?: string | null }) {
    // The component stack makes "which screen part broke" clear in the logs.
    console.error('Screen crashed', error, info?.componentStack ?? '')
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <Card className="mx-auto mt-10 max-w-lg">
        <CardBody className="space-y-3 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-warning" />
          <h2 className="text-lg font-semibold">Something went wrong on this screen</h2>
          <p className="text-sm text-muted-foreground">
            Your data is safe. Try going to another screen, or reload. If it keeps happening, send the log file (Settings → Data → Open logs
            folder).
          </p>
          <p className="rounded bg-muted p-2 font-mono text-xs break-all text-muted-foreground">{this.state.error.message}</p>
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </CardBody>
      </Card>
    )
  }
}
