import type { Capabilities } from './types'

/** Names of the speech and language provider, as the server reports them. Nothing in the interface hard-codes a vendor. */
export const names = { provider: 'Server voice', llm: 'Language model', vision: 'Document reader', trainsOnData: false }

export function setProviderNames(c?: Capabilities | null) {
  if (!c?.providerName) return
  names.provider = c.providerName
  names.llm = c.llmLabel || c.providerName
  names.vision = c.visionLabel || c.providerName
  names.trainsOnData = !!c.trainsOnData
}
