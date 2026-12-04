import * as React from 'react';
import {
  RecordPreview,
  type RecordPreviewEntry,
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

import { AstraPreviewCite } from './cite';
import {
  createAstraArtifactRenderer,
  useAstraPublicationDetails,
  type AstraPublication,
} from './publication/AstraPublicationProvider';
import { displayScope } from './rendererUtils';
import { useAstraColorScheme } from './themeScope';

export interface AstraPreviewPopoverProps {
  publication: AstraPublication;
  /** The universe the record is read in; a placed request may differ from the page. */
  universeRef: string | undefined;
  entry: RecordPreviewEntry;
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

/**
 * The single MyST host adapter around astra-ui's positioning-agnostic preview.
 * It supplies verified assets, resolved citations, nested previews and portal
 * brand/scheme scope without duplicating any record-card implementation.
 */
export function AstraPreviewPopover({
  publication,
  universeRef,
  entry,
  trigger,
  triggerClassName = 'astra-ref-trigger',
  openDetailsOnTrigger = true,
}: AstraPreviewPopoverProps) {
  const scheme = useAstraColorScheme();
  const details = useAstraPublicationDetails();
  const renderArtifact = React.useMemo(
    () => createAstraArtifactRenderer(publication),
    [publication],
  );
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
  const kind = entryKind(entry);
  // A value token previews the output record behind it, so that is what the
  // accessible name announces.
  const spokenKind = (kind === 'value' ? 'output' : kind).replace('_', ' ');
  const previewEntry = entryForPreview(entry, universeRef);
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
        className: 'lightcone-brand astra-isolate',
        'data-entry-kind': entry.kind,
        'data-value-product':
          entry.kind === 'value' && entry.product ? '' : undefined,
        'data-lightcone-color-scheme': scheme,
        'data-astra-color-scheme': scheme,
      }}
    >
      <LabelsProvider labels={PREVIEW_LABELS}>
        <RecordPreview
          entry={previewEntry}
          document={publication.document}
          index={publication.index}
          universeRef={universeRef}
          statusReport={publication.status}
          renderArtifact={renderArtifact}
          renderCitation={(doi) => <AstraPreviewCite doi={doi} />}
          renderRecordReference={renderRecordReference}
          onOpenRecord={details?.onOpenRecord}
        />
      </LabelsProvider>
    </PreviewPopover>
  );
}
