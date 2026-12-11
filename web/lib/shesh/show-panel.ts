/** Show the tab that holds a panel and scroll it into view (EvidenceColumn listens). Its own module so the provider
 *  can call it without importing the panels. */
export const SHOW_PANEL_EVENT = 'shesh:show'
export function showPanel(panelId: string) {
  window.dispatchEvent(new CustomEvent(SHOW_PANEL_EVENT, { detail: panelId }))
}
