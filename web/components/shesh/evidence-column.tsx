import { DocumentPanel } from './panels/document-panel'
import { FactsPanel } from './panels/facts-panel'
import { FollowupPanel } from './panels/followup-panel'
import { LadderPanel } from './panels/ladder-panel'
import { MeaningLensPanel } from './panels/meaning-lens-panel'
import { PassbookPanel } from './panels/passbook-panel'
import { StuckPanel } from './panels/stuck-panel'
import { TracePanel } from './panels/trace-panel'

export function EvidenceColumn() {
  return (
    <div className="flex min-w-0 flex-col gap-5" aria-label="Evidence">
      <DocumentPanel />
      <MeaningLensPanel />
      <PassbookPanel />
      <FactsPanel />
      <FollowupPanel />
      <StuckPanel />
      <LadderPanel />
      <TracePanel />
    </div>
  )
}
