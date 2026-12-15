/** Optional host configuration for an offline srcdoc embed; ordinary views keep their defaults. */
export type HubPresentationConfig = { enabled?: boolean; view?: 'finale' | 'shift'; speed?: number };
declare global { interface Window { __HUB_PRESENTATION__?: HubPresentationConfig } }
export function presentationConfig() {
  const query = new URLSearchParams(window.location.search);
  const host = window.__HUB_PRESENTATION__;
  const enabled = host?.enabled ?? query.get('presentation') === '1';
  const requestedSpeed = Number(host?.speed ?? query.get('speed') ?? 2);
  const speed = enabled && Number.isFinite(requestedSpeed) ? Math.max(1, Math.min(4, requestedSpeed)) : 1;
  return { enabled, speed, view: host?.enabled ? host.view : undefined };
}
