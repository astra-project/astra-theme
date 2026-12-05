import * as React from 'react';
import {
  DecisionCard,
  RecordPreview,
  type ArtifactRenderer,
  type DecisionCardProps,
  type RecordPreviewEntry,
  type RecordPreviewProps,
  type RecordPreviewReferenceRenderer,
} from '@astra-spec/ui/components';
import { LabelsProvider, type AstraLabelOverrides } from '@astra-spec/ui/lib';
import {
  analysisTitle,
  recordKind,
  recordTitle,
  type SurfaceKind,
} from '@astra-spec/ui/model';
import { PreviewPopover } from '@astra-spec/ui/primitives';
import type { GenericNode } from 'myst-common';

import { AstraPreviewCite } from './cite';
import {
  createAstraArtifactRenderer,
  useAstraPublicationDetails,
  type AstraPublication,
} from './publication/AstraPublicationProvider';
import { displayScope, nodeClassName, nodeHtmlId } from './rendererUtils';

export interface AstraRecordPreviewProps
  extends Pick<RecordPreviewProps, 'framed' | 'renderArtifact'> {
  publication: AstraPublication;
  /** The universe the record is read in; a placed request may differ from the page. */
  universeRef: string | undefined;
  entry: RecordPreviewEntry;
}

export interface AstraPreviewPopoverProps
  extends Pick<AstraRecordPreviewProps, 'publication' | 'universeRef' | 'entry'> {
  trigger: React.ReactElement;
  /** Keep the legacy trigger hotspot/inline styling without vendoring positioning. */
  triggerClassName?: string;
  /** Related preview buttons already hand off through RecordPreview. */
  openDetailsOnTrigger?: boolean;
}

/** Copy retained by the publication theme's pre-astra-ui preview cards. */
const PREVIEW_LABELS = {
  kinds: {
    analysis: 'Sub-analysis',
    prior_insight: 'Prior insight',
  },
  preview: {
    remainingDecisionDetails: (count: number) =>
      `+ ${count} more in the decision panel`,
  },
} satisfies AstraLabelOverrides;

function entryKind(entry: RecordPreviewEntry): SurfaceKind | 'value' {
  if (entry.kind === 'value') return 'value';
  if (entry.kind === 'analysis') return 'analysis';
  return recordKind(entry.record);
}

function entryTitle(entry: RecordPreviewEntry): string {
  return entry.kind === 'analysis'
    ? analysisTitle(entry.analysis)
    : recordTitle(entry.record);
}

function entryForPreview(
  entry: RecordPreviewEntry,
  universeRef: string | undefined,
): RecordPreviewEntry {
  // The released analysis preview intentionally showed its title and counts,
  // while the full analysis page remains the source of descriptive copy.
  if (entry.kind === 'analysis') {
    return entry.analysis.description
      ? { ...entry, analysis: { ...entry.analysis, description: undefined } }
      : entry;
  }
  if (entry.kind !== 'record') return entry;
  const kind = recordKind(entry.record);
  if (kind !== 'finding' && kind !== 'prior_insight') return entry;
  const insight = entry.record as import('@astra-spec/sdk/reports').Insight;
  const scope = displayScope(insight.scope, universeRef);
  return scope === insight.scope
    ? entry
    : { ...entry, record: { ...entry.record, scope } };
}

function withDetailInteraction(
  trigger: React.ReactElement,
  openDetails: () => void,
): React.ReactElement {
  const element = trigger as React.ReactElement<
    React.HTMLAttributes<HTMLElement>
  >;
  const { onClick, onKeyDown } = element.props;
  const nativeInteraction =
    typeof element.type === 'string' &&
    ['a', 'button', 'input', 'select', 'textarea', 'summary'].includes(
      element.type,
    );
  return React.cloneElement(element, {
    ...(!element.props.role && !nativeInteraction ? { role: 'button' } : {}),
    onClick(event) {
      onClick?.(event);
      if (!event.defaultPrevented) openDetails();
    },
    onKeyDown(event) {
      onKeyDown?.(event);
      if (
        event.defaultPrevented ||
        event.repeat ||
        (event.key !== 'Enter' && event.key !== ' ')
      ) {
        return;
      }
      event.preventDefault();
      openDetails();
    },
  });
}

const previewCitation = (doi: string) => <AstraPreviewCite doi={doi} />;

/**
 * What an astra-ui record card asks of this host: the publication's index,
 * resolved citations, a nested preview on each related record, and the record
 * dialog.
 */
function useRecordHost(publication: AstraPublication) {
  const details = useAstraPublicationDetails();
  const renderRecordReference =
    React.useCallback<RecordPreviewReferenceRenderer>(
      ({ target, trigger: relatedTrigger }) => (
        <AstraPreviewPopover
          publication={publication}
          universeRef={target.universeRef}
          entry={{
            kind: 'record',
            record: target.record,
            analysis: target.analysis,
          }}
          trigger={relatedTrigger}
          triggerClassName=""
          openDetailsOnTrigger={false}
        />
      ),
      [publication],
    );
  return {
    index: publication.index,
    renderCitation: previewCitation,
    renderRecordReference,
    onOpenRecord: details?.onOpenRecord,
  };
}

/**
 * The single MyST host adapter around astra-ui's positioning-agnostic preview.
 * It supplies verified assets, resolved citations and nested previews without
 * duplicating any record-card implementation.
 */
export function AstraRecordPreview({
  publication,
  universeRef,
  entry,
  renderArtifact: suppliedArtifact,
  ...props
}: AstraRecordPreviewProps) {
  const host = useRecordHost(publication);
  const renderArtifact = React.useMemo(
    () => suppliedArtifact ?? createAstraArtifactRenderer(publication),
    [suppliedArtifact, publication],
  );
  return (
    <LabelsProvider labels={PREVIEW_LABELS}>
      <RecordPreview
        {...props}
        {...host}
        entry={entryForPreview(entry, universeRef)}
        document={publication.document}
        universeRef={universeRef}
        statusReport={publication.status}
        renderArtifact={renderArtifact}
      />
    </LabelsProvider>
  );
}

/**
 * The author places the figures of a page. A card set among them names its
 * outputs, and each name previews its figure.
 */
const namedOnly: ArtifactRenderer = () => null;

interface PlacedNode {
  node: GenericNode;
  /** The MySTRA class of the node, kept on the island with the author's own. */
  recognitionClass: string;
}

/**
 * The island of a card set in the page. It takes the place and the anchor of
 * the MyST node; astra-ui styles the card, and the article's prose rules stay
 * out of it.
 */
function AstraPlaced({
  node,
  recognitionClass,
  children,
}: PlacedNode & { children: React.ReactNode }) {
  const classes = new Set([
    recognitionClass,
    ...nodeClassName(node).split(/\s+/).filter(Boolean),
  ]);
  return (
    <div
      id={nodeHtmlId(node)}
      // MyST's outline lists the article's headings, not a card's title.
      className={`${[...classes].join(' ')} astra-placed astra-ui astra-isolate not-prose exclude-from-outline`}
    >
      {children}
    </div>
  );
}

/**
 * A record set in the page is the card its references preview, in the frame
 * the popover draws.
 */
export function AstraPlacedRecord({
  node,
  recognitionClass,
  ...props
}: Omit<AstraRecordPreviewProps, 'framed'> & PlacedNode) {
  return (
    <AstraPlaced node={node} recognitionClass={recognitionClass}>
      <AstraRecordPreview {...props} framed renderArtifact={namedOnly} />
    </AstraPlaced>
  );
}

/**
 * A decision set in the page has more to say than its preview holds: astra-ui's
 * decision card shows its rationale, its options with the reason each excluded
 * one was set aside, and the evidence behind it, one view at a time.
 */
export function AstraPlacedDecision({
  node,
  publication,
  ...props
}: Pick<DecisionCardProps, 'record' | 'analysis' | 'universeRef'> & {
  node: GenericNode;
  publication: AstraPublication;
}) {
  const host = useRecordHost(publication);
  return (
    <AstraPlaced node={node} recognitionClass="astra-decision">
      <LabelsProvider labels={PREVIEW_LABELS}>
        <DecisionCard {...props} {...host} />
      </LabelsProvider>
    </AstraPlaced>
  );
}

/**
 * The preview a reference opens on hover or focus. The portal takes its tokens
 * and colour scheme from the page root, like every astra-ui island.
 */
export function AstraPreviewPopover({
  publication,
  universeRef,
  entry,
  trigger,
  triggerClassName = 'astra-ref-trigger',
  openDetailsOnTrigger = true,
}: AstraPreviewPopoverProps) {
  const details = useAstraPublicationDetails();
  const kind = entryKind(entry);
  // A value token previews the output record behind it, so that is what the
  // accessible name announces.
  const spokenKind = (kind === 'value' ? 'output' : kind).replace('_', ' ');
  const wrappedTrigger = triggerClassName ? (
    <span className={triggerClassName}>{trigger}</span>
  ) : (
    trigger
  );
  const opensRecord =
    entry.kind !== 'analysis' && details
      ? () =>
          details.onOpenRecord(
            entry.record,
            entry.analysis,
            universeRef,
          )
      : undefined;
  const detailTrigger =
    openDetailsOnTrigger && opensRecord
      ? withDetailInteraction(wrappedTrigger, opensRecord)
      : wrappedTrigger;

  return (
    <PreviewPopover
      trigger={detailTrigger}
      kind={kind}
      label={`${entryTitle(entry)} ${spokenKind} preview`}
      portalProps={{
        className: 'astra-isolate',
        'data-entry-kind': entry.kind,
        'data-value-product':
          entry.kind === 'value' && entry.product ? '' : undefined,
      }}
    >
      <AstraRecordPreview
        publication={publication}
        universeRef={universeRef}
        entry={entry}
      />
    </PreviewPopover>
  );
}
