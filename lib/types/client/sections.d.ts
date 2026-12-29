/**
 * Presentational blocks of the v0.10 live sidebar card.
 *
 * Everything here is a pure view over a `MissionSnapshot` plus the interaction state
 * owned by `panel.tsx`: no timers, no polling, no DOM reads and no Remote calls. The
 * sidebar composes these blocks inside its own surfaces; `test/panel.test.tsx` renders
 * them directly with fixed snapshots. Every color comes from the host's semantic theme
 * tokens (see `theme.ts`) and every label goes through `t()` (see `locales.ts`).
 *
 * The v0.10 split keeps the interesting decisions in `derived.ts` (evidence status,
 * acceptance reasons, list filters, the next-step priority and selection
 * reconciliation), so this module only decides markup and geometry.
 *
 * @module @jiyr0119/dsh-mission-deck/client/sections
 */
import type { JSX } from 'react';
import type { AcceptanceView, EvidenceView, MissionSnapshot, PlanView } from '../shared';
import { type AcceptanceFilter, type EvidenceFilter } from './derived';
import { type Tone } from './theme';
/** Stable ids used by `aria-controls` / `aria-labelledby` inside one live sidebar card. */
export declare const ACCEPTANCE_LIST_ID = "dsh-acceptance-list";
export declare const ACCEPTANCE_HEADING_ID = "dsh-acceptance-heading";
export declare const EVIDENCE_LIST_ID = "dsh-evidence-list";
export declare const EVIDENCE_HEADING_ID = "dsh-evidence-heading";
/** Fill `{name}` placeholders in one localized template. Unknown placeholders stay intact. */
export declare function fill(template: string, params: Readonly<Record<string, string | number>>): string;
/** Short local ledger time, `MM-DD HH:mm` (never a relative "x minutes ago" phrase). */
export declare function shortAt(value: string): string;
/** Status label and tone for one snapshot; same rules as the floating aside summary. */
export declare function statusOf(snapshot: MissionSnapshot): {
    key: string;
    tone: Tone;
};
/** Tone for one coverage-ring segment: covered, needs attention, or nothing yet. */
export declare function acceptanceTone(item: AcceptanceView): Tone;
/**
 * Mark, tone and trailing text for one acceptance row (kept for compatibility with
 * older callers; the interactive row uses {@link acceptanceTagOf} via the same reason).
 */
export declare function acceptanceState(item: AcceptanceView, t: (key: string) => string): {
    mark: string;
    tone: Tone;
    tail: string;
    attention: boolean;
};
/** Props of the next-step callout: a snapshot, the translator and the locate action. */
export interface NextStepBlockProps {
    /** Snapshot to derive the next step from. */
    readonly snapshot: MissionSnapshot;
    /** Localized string lookup. */
    readonly t: (key: string) => string;
    /** Focus and select one acceptance criterion (called by the locatable items). */
    readonly onGotoAcceptance?: (id: number) => void;
}
/**
 * The "next step" callout: always derived from the snapshot, never stored.
 *
 * Priority comes from `nextStepOf`: closed → blocking review (only when the close policy
 * requires a review) → uncovered items → ready to close → waiting (review / user /
 * unknown). Colors follow the DSH tokens, and every tone also carries a full sentence
 * so the meaning never rests on color alone.
 * @param props - snapshot, translator and locate callback.
 * @returns the callout, or null for an empty snapshot.
 */
export declare function NextStepBlock({ snapshot, t, onGotoAcceptance }: NextStepBlockProps): JSX.Element | null;
/** Props of the overview card content. */
export interface MissionOverviewProps {
    /** Snapshot to summarize. */
    readonly snapshot: MissionSnapshot;
    /** Localized string lookup. */
    readonly t: (key: string) => string;
    /** Locate one acceptance criterion from the next-step callout. */
    readonly onGotoAcceptance?: (id: number) => void;
}
/**
 * Overview card content: segmented coverage ring, status, goal, review/acceptance
 * markers, visible color legend with counts, and the derived next step.
 * @param props - snapshot, translator and next-step locate callback.
 * @returns the overview content wrapped in `data-dsh-mission-overview`.
 */
export declare function MissionOverview({ snapshot, t, onGotoAcceptance }: MissionOverviewProps): JSX.Element;
/** Props of the interactive acceptance card. */
export interface AcceptanceSectionProps {
    /** Snapshot to render. */
    readonly snapshot: MissionSnapshot;
    /** Localized string lookup. */
    readonly t: (key: string) => string;
    /** Selected acceptance id, or null. */
    readonly selectedAccId?: number | null;
    /** Active acceptance filter. */
    readonly accFilter?: AcceptanceFilter;
    /** Acceptance ids claimed by the focused evidence record (highlighted, not hidden). */
    readonly highlightedAccIds?: readonly number[] | null;
    /** Id of the focused evidence record, shown in each linked row's marker. */
    readonly linkedEvidenceId?: string | null;
    /** Toggle one acceptance row. */
    readonly onSelect?: (id: number) => void;
    /** Change the acceptance filter. */
    readonly onFilter?: (filter: AcceptanceFilter) => void;
    /** Reset the acceptance filter to `all` (empty-state button). */
    readonly onClearFilter?: () => void;
    /** Id of the evidence list controlled by the filter and referenced by each row. */
    readonly evidenceListId?: string;
    /** Id of the acceptance list controlled by the filter chips. */
    readonly acceptanceListId?: string;
    /** Id of the section heading. */
    readonly headingId?: string;
}
/**
 * Acceptance card: filter chips with counts and one interactive button per criterion.
 *
 * Rows toggle selection through `aria-pressed`; covered criteria are visually quieter,
 * uncovered criteria keep the stronger text, and each row carries a text state tag (the
 * mark and label are never color-only). When evidence is focused, its linked criteria
 * stay visible and get a tinted highlight plus an "eX points here" marker.
 * @param props - snapshot, interaction state and callbacks.
 * @returns the acceptance card content.
 */
export declare function AcceptanceSection({ snapshot, t, selectedAccId, accFilter, highlightedAccIds, linkedEvidenceId, onSelect, onFilter, onClearFilter, evidenceListId, acceptanceListId, headingId, }: AcceptanceSectionProps): JSX.Element;
/** Localized label for an evidence filter value (also used in empty states). */
export declare function evidenceFilterLabelOf(filter: EvidenceFilter, t: (key: string) => string): string;
/** Props of the interactive evidence card. */
export interface EvidenceSectionProps {
    /** Snapshot to render. */
    readonly snapshot: MissionSnapshot;
    /** Localized string lookup. */
    readonly t: (key: string) => string;
    /** Selected acceptance id (filters the list and shows the selection banner). */
    readonly selectedAccId?: number | null;
    /** Focused evidence id, or null. */
    readonly selectedEvId?: string | null;
    /** Active evidence status filter. */
    readonly evidenceFilter?: EvidenceFilter;
    /** Whether the list is expanded beyond the latest six rows. */
    readonly showAll?: boolean;
    /** Whether an `openFile` callback exists in the shell; controls the file "Open" button. */
    readonly canOpenFile?: boolean;
    /** Toggle one evidence row focus. */
    readonly onToggleEvidence?: (id: string) => void;
    /** Change the evidence status filter. */
    readonly onFilter?: (filter: EvidenceFilter) => void;
    /** Copy one record's ref (clipboard + fallback). */
    readonly onCopy?: (record: EvidenceView) => void;
    /** Open one file record's location in the right-sidebar preview. */
    readonly onOpen?: (record: EvidenceView) => void;
    /** Toggle expanded/collapsed for the latest-six list. */
    readonly onShowAll?: () => void;
    /** Clear the selected acceptance and its evidence filter (empty-state / banner). */
    readonly onClearAcc?: () => void;
    /** Clear the evidence status filter. */
    readonly onClearFilter?: () => void;
    /** Id of the evidence list (controlled by filters and show-all). */
    readonly evidenceListId?: string;
    /** Id of the acceptance list (controlled by evidence rows). */
    readonly acceptanceListId?: string;
    /** Id of the section heading. */
    readonly headingId?: string;
}
/**
 * Evidence card: count line, composition bar, status filter chips, latest-six list with
 * "show all", per-row copy/open actions and the four empty states.
 *
 * Selection rows are real buttons (`aria-pressed`); copy/open are sibling buttons so
 * activating them never toggles the row. Copy and open callbacks are supplied by the
 * panel; this view itself never touches the clipboard, DOM or Remote.
 * @param props - snapshot, view state, callbacks and element ids.
 * @returns the evidence card content.
 */
export declare function EvidenceSection({ snapshot, t, selectedAccId, selectedEvId, evidenceFilter, showAll, canOpenFile, onToggleEvidence, onFilter, onCopy, onOpen, onShowAll, onClearAcc, onClearFilter, evidenceListId, acceptanceListId, headingId, }: EvidenceSectionProps): JSX.Element;
/**
 * Sticky prompt shown while an evidence row is focused: linked acceptance ids, a
 * "locate criterion" action for the first linked criterion and "clear highlight".
 * An unlinked record says so (`ev.claims.none`) and still offers "clear highlight".
 * @param props - focused record, translator and the two actions.
 * @returns the focus bar.
 */
export declare function EvidenceFocusBar({ record, t, onLocate, onClear, }: {
    readonly record: EvidenceView;
    readonly t: (key: string) => string;
    readonly onLocate?: () => void;
    readonly onClear?: () => void;
}): JSX.Element;
/**
 * Recorded plan, rendered as a numbered list with its basis.
 * @param props - plan and translator.
 * @returns the plan card content.
 */
export declare function PlanBlock({ plan, t }: {
    readonly plan: PlanView;
    readonly t: (key: string) => string;
}): JSX.Element;
/**
 * Previous missions, as a compact footer list with outcome, goal and frozen coverage.
 * @param props - snapshot and translator.
 * @returns the history card content.
 */
export declare function HistoryBlock({ snapshot, t }: {
    readonly snapshot: MissionSnapshot;
    readonly t: (key: string) => string;
}): JSX.Element;
