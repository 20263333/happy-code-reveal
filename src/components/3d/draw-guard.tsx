import { Component, type ReactNode } from 'react';

/** Shows a plain note instead of an empty box when the browser cannot draw 3D, or when a section cannot be drawn from the records it got. */
export class Fallback3D extends Component<{ note: (reason: string) => ReactNode; children: ReactNode }, { reason: string | null }> {
  override state: { reason: string | null } = { reason: null };
  static getDerivedStateFromError(error: unknown) { return { reason: (error instanceof Error ? error.message : String(error)).slice(0, 240) || 'unknown' }; }
  override componentDidCatch(error: unknown) { console.error('[3d]', error); }
  override render() { return this.state.reason == null ? this.props.children : this.props.note(this.state.reason); }
}
/** The technical reason in small print, so a screenshot of the page is enough to find the cause. */
export const Reason = ({ text }: { text: string }) => <p className="break-words px-4 pb-2 text-[11px] text-muted-foreground" data-testid="monitoring-3d-reason">{text}</p>;
/** Whether this browser can draw 3D at all; without the check the picture would stay an empty box. */
export function canDraw3D(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch { return false; }
}
