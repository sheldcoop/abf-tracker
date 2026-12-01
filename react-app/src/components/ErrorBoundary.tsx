/**
 * Keeps one broken page from blanking the whole app: shows what happened with "Try this page again"
 * and "Reload". Resets on its own when the person opens another page.
 */
import { Component, type ReactNode } from "react";

interface Props { page: string; children: ReactNode }
interface State { error: Error | null; page: string }

export class PageErrorBoundary extends Component<Props, State> {
  state: State = { error: null, page: this.props.page };

  static getDerivedStateFromError(error: Error): Partial<State> { return { error }; }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.page !== state.page ? { page: props.page, error: null } : null;
  }

  componentDidCatch(error: Error) { console.error("Page error", error); }

  render() {
    if (!this.state.error) return this.props.children;
    return <section className="card page-error" role="alert">
      <h2>This page hit a problem</h2>
      <p>Your data is safe: nothing was saved by this error. Try the page again, or reload the app.</p>
      <p className="hint">{this.state.error.message}</p>
      <div className="actions">
        <button type="button" className="btn" onClick={() => this.setState({ error: null })}>Try this page again</button>
        <button type="button" className="secondary" onClick={() => window.location.reload()}>Reload</button>
      </div>
    </section>;
  }
}
