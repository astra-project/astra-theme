import { useBaseurl } from '@myst-theme/providers';
import { previewHref } from '../viewerTransport';
import { InlineReference } from '@astra-spec/ui/primitives';
import * as React from 'react';
import {
  getSelectedOption,
  walkResultDependencies,
  type Analysis,
  type Decision,
  type Input,
  type Option,
  type Output,
  type ResolvedAnalysisIndex,
} from '@astra-spec/sdk/reports';
import {
  locateRecord,
  outputRelations,
  outputResult,
  recordId,
} from '@astra-spec/ui/model';
import { Prose } from '@astra-spec/ui/primitives';
import type { GenericNode } from 'myst-common';
import { MyST } from 'myst-to-react';

import { AstraPreviewPopover } from '../preview';
import type { AstraPublication } from '../publication/AstraPublicationProvider';
import {
  NeutralNode,
  nodeClassName,
  nodeHtmlId,
  useAstraRecord,
} from '../rendererUtils';

type OutputSubtype = 'figure' | 'table' | 'metric' | 'unknown';

function subtypeOf(node: GenericNode): OutputSubtype {
  const classes = new Set(nodeClassName(node).split(/\s+/).filter(Boolean));
  if (classes.has('astra-output--figure')) return 'figure';
  if (classes.has('astra-output--table')) return 'table';
  if (classes.has('astra-output--metric')) return 'metric';
  return 'unknown';
}

function nodeText(node: GenericNode | undefined): string {
  if (!node) return '';
  if (typeof node.value === 'string') return node.value;
  return (node.children ?? []).map((child) => nodeText(child)).join('');
}

interface MetricView {
  value: string;
  uncertainty?: string;
  unit?: string;
  label?: string;
}

/** Recover the exact build-time metric parts already present in neutral MyST. */
function metricFromChildren(node: GenericNode): MetricView | undefined {
  const queue: GenericNode[] = [...(node.children ?? [])];
  while (queue.length) {
    const candidate = queue.shift()!;
    if (candidate.type !== 'paragraph') {
      queue.unshift(...(candidate.children ?? []));
      continue;
    }
    const children = candidate.children ?? [];
    const labelNode = children[0];
    if (labelNode?.type !== 'strong') continue;
    const pieces = children.slice(1).map((child) => nodeText(child).trim());
    const value = pieces.shift();
    if (!value) continue;
    const uncertaintyPiece = pieces[0]?.match(/^±\s*(.+)$/);
    const uncertainty = uncertaintyPiece?.[1];
    if (uncertaintyPiece) pieces.shift();
    const unit = pieces.join(' ').trim() || undefined;
    const label = nodeText(labelNode).replace(/:\s*$/, '').trim() || undefined;
    return { value, uncertainty, unit, label };
  }
  return undefined;
}

function MetricStat({ metric }: { metric: MetricView }) {
  return (
    <div className="astra-metric">
      <span className="astra-metric__value">{metric.value}</span>
      {metric.uncertainty ? (
        <span className="astra-metric__uncertainty">{metric.uncertainty}</span>
      ) : null}
      {metric.unit ? (
        <span className="astra-metric__unit">{metric.unit}</span>
      ) : null}
      {metric.label ? (
        <span className="astra-metric__label">{metric.label}</span>
      ) : null}
    </div>
  );
}

interface ProvenanceDecision {
  decision: Decision;
  analysis: Analysis;
  universe?: string;
  option?: Option;
  /** The declaring analysis's key ("root" for the root), when not this page's. */
  via?: string;
}
interface SourceInput {
  input: Input;
  /** The input's id, or its full ref when two sources share that id. */
  name: string;
}
interface TracedProvenance {
  decisions: ProvenanceDecision[];
  inputs: SourceInput[];
}

/** Terminal inputs the output's result reads, each once, in depth-first order. */
function sourceInputs(
  index: ResolvedAnalysisIndex,
  output: Output,
  universe: string | undefined,
): Input[] {
  const seed = outputResult(index, output, universe);
  // An unplanned output keeps its authored input references.
  const refs = seed
    ? [seed, ...walkResultDependencies(index, seed.id)].flatMap((result) =>
        result.inputs.flatMap((source) => source.input ?? []),
      )
    : (output.inputs ?? []).map((reference) => reference.target);
  const inputs = new Map<string, Input>();
  for (const ref of refs) {
    const located = locateRecord(index, ref);
    if (located?.kind === 'input') inputs.set(located.record.ref, located.record);
  }
  return [...inputs.values()];
}

/**
 * The output's decisions as astra-ui groups them for its previews and dialogs,
 * with the option each selects and the analysis an inherited one comes from.
 */
function traceOutputProvenance(
  index: ResolvedAnalysisIndex,
  activeAnalysis: Analysis,
  output: Output,
  universe: string | undefined,
): TracedProvenance {
  const decisions = outputRelations(index, output, universe).decisions.flatMap(
    (link): ProvenanceDecision[] => {
      const located = locateRecord(index, link.ref);
      if (located?.kind !== 'decision') return [];
      const option = link.universeRef
        ? getSelectedOption(index, link.universeRef, link.ref)
        : undefined;
      const { key } = located.analysis;
      return [
        {
          decision: located.record,
          analysis: located.analysis,
          universe: link.universeRef,
          option,
          via: key === activeAnalysis.key ? undefined : key || 'root',
        },
      ];
    },
  );
  const inputs = sourceInputs(index, output, universe);
  const idCounts = new Map<string, number>();
  for (const input of inputs) {
    const id = recordId(input);
    idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  }
  return {
    decisions,
    inputs: inputs.map((input) => {
      const id = recordId(input);
      return { input, name: idCounts.get(id)! > 1 ? input.ref : id };
    }),
  };
}

function ProvenanceDecisionRef({
  item,
  publication,
}: {
  item: ProvenanceDecision;
  publication: AstraPublication;
}) {
  const baseurl = useBaseurl();
  const label = item.decision.label ?? recordId(item.decision);
  // A decision declared by this page's analysis links to its anchor here. An
  // inherited one lives on a page whose route the publication does not carry,
  // so it opens in the record dialog instead of a guessed URL.
  const trigger = item.via ? (
    <InlineReference kind="decision" className="astra-ref astra-ref--decision">
      {label}
    </InlineReference>
  ) : (
    <InlineReference kind="decision" asChild>
      <a
        className="astra-ref astra-ref--decision"
        href={previewHref(`#decision-${recordId(item.decision)}`, baseurl)}
      >
        {label}
      </a>
    </InlineReference>
  );
  return (
    <AstraPreviewPopover
      publication={publication}
      universeRef={item.universe}
      entry={{ kind: 'record', record: item.decision, analysis: item.analysis }}
      trigger={trigger}
    />
  );
}

function ProvenanceDrawer({
  output,
  publication,
  universe,
}: {
  output: Output;
  publication: AstraPublication;
  universe: string | undefined;
}) {
  const { index, activeAnalysis } = publication;
  // The SDK trace keeps every dependency route, so compute it once per output.
  const { decisions, inputs } = React.useMemo(
    () => traceOutputProvenance(index, activeAnalysis, output, universe),
    [index, activeAnalysis, output, universe],
  );
  if (!decisions.length && !inputs.length) return null;

  return (
    <details className="astra-output__provenance">
      <summary>Provenance</summary>
      {decisions.length ? (
        <>
          <div className="astra-card__section">
            Decisions ({decisions.length})
          </div>
          <ul className="astra-output__prov-decisions">
            {decisions.map((item) => (
              <li
                key={JSON.stringify([item.decision.ref, item.universe])}
                className="astra-output__prov-row"
              >
                <ProvenanceDecisionRef item={item} publication={publication} />
                {item.via ? (
                  <span className="astra-prov-via">via {item.via}</span>
                ) : null}
                {item.option ? (
                  <span className="astra-prov-selection">
                    {item.option.label ?? item.option.id}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {inputs.length ? (
        <>
          <div className="astra-card__section">
            Source data ({inputs.length})
          </div>
          <div className="astra-output__prov-row">
            {inputs.map(({ input, name }) => (
              <code
                key={input.ref}
                className="astra-flow__node"
                title={input.label ?? input.ref}
              >
                {name}
              </code>
            ))}
          </div>
        </>
      ) : null}
    </details>
  );
}

function OutputCaption({ output }: { output: Output }) {
  const text = output.description ?? output.label;
  return text ? (
    <div className="astra-output__caption">
      <Prose text={text} field="description" />
    </div>
  ) : null;
}

export interface AstraOutputProps {
  node: GenericNode;
}

/** Existing output chrome/provenance over canonical SDK records and neutral artifacts. */
export function AstraOutput({ node }: AstraOutputProps): React.ReactElement {
  const located = useAstraRecord(node, 'output');
  const identifier = nodeHtmlId(node) ?? (node as { id?: string }).id;
  const subtype = subtypeOf(node);
  const baseClass = nodeClassName(node);
  const className = baseClass.split(/\s+/).includes('astra-output')
    ? baseClass
    : [
        'astra-output',
        subtype !== 'unknown' ? `astra-output--${subtype}` : '',
        baseClass,
      ]
        .filter(Boolean)
        .join(' ');
  const stockChildren = <MyST ast={node.children} />;

  if (!located) {
    return <NeutralNode node={node} recognitionClass="astra-output" />;
  }

  const { publication, universe, record: output } = located;
  const hasStockChildren = Boolean(node.children?.length);
  const actualSubtype =
    subtype === 'unknown' && output.type === 'metric' ? 'metric' : subtype;
  const metric =
    actualSubtype === 'metric' ? metricFromChildren(node) : undefined;

  let body: React.ReactNode = hasStockChildren ? stockChildren : null;
  if (actualSubtype === 'metric' && metric)
    body = <MetricStat metric={metric} />;
  if (!body && actualSubtype === 'metric')
    body = <OutputCaption output={output} />;

  return (
    <div className={className} id={identifier}>
      {body}
      {actualSubtype !== 'metric' && !hasStockChildren ? (
        <OutputCaption output={output} />
      ) : null}
      <ProvenanceDrawer
        output={output}
        publication={publication}
        universe={universe}
      />
    </div>
  );
}

export default AstraOutput;
