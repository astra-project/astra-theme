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
import { ArtifactPreview } from '@astra-spec/ui/components';
import type { MetricPreviewData } from '@astra-spec/ui/lib';
import {
  locateRecord,
  outputRelations,
  outputResult,
  recordId,
  type RecordKind,
} from '@astra-spec/ui/model';
import { Prose } from '@astra-spec/ui/primitives';
import type { GenericNode } from 'myst-common';
import { MyST } from 'myst-to-react';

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

/** Recover the exact build-time metric parts already present in neutral MyST. */
function metricFromChildren(node: GenericNode): MetricPreviewData | undefined {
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
    return { kind: 'metric', value, uncertainty, unit, label };
  }
  return undefined;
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

const text = (key: string, value: string): GenericNode => ({
  type: 'text',
  key,
  value,
});

/** The inline token MySTRA writes for a record, which the theme previews. */
function referenceNode(
  key: string,
  kind: RecordKind,
  record: Decision | Input,
  label: string,
  universe?: string,
): GenericNode {
  return {
    type: 'span',
    key,
    class: `astra-ref astra-ref--${kind}`,
    data: {
      astra: {
        kind,
        id: recordId(record),
        ref: record.ref,
        ...(universe ? { universe } : {}),
      },
    },
    children: [text(`${key}-label`, label)],
  };
}

/**
 * The drawer is MyST content: a stock dropdown whose records are the same
 * tokens as in prose, so each previews and opens like any other reference.
 */
function provenanceNode(
  output: Output,
  { decisions, inputs }: TracedProvenance,
): GenericNode | undefined {
  if (!decisions.length && !inputs.length) return undefined;
  const key = `astra-provenance-${output.ref}`;
  const section = (name: string, label: string): GenericNode => ({
    type: 'paragraph',
    key: `${key}-${name}`,
    children: [
      {
        type: 'strong',
        key: `${key}-${name}-label`,
        children: [text(`${key}-${name}-text`, label)],
      },
    ],
  });
  const children: GenericNode[] = [
    {
      type: 'summary',
      key: `${key}-summary`,
      children: [text(`${key}-summary-text`, 'Provenance')],
    },
  ];
  if (decisions.length) {
    children.push(section('decisions', `Decisions (${decisions.length})`), {
      type: 'paragraph',
      key: `${key}-decision-list`,
      // One decision a line. The glyph of its token marks the line, so the
      // lines are not a list with markers of its own.
      children: decisions.flatMap((item, position) => {
        const row = `${key}-${item.decision.ref}-${item.universe ?? ''}`;
        // A decision another analysis declares is read through it; the option
        // is the one selected in the universe the output is built in.
        const selection = [
          item.via ? ` (via ${item.via})` : '',
          item.option ? `: ${item.option.label ?? item.option.id}` : '',
        ].join('');
        return [
          ...(position ? [{ type: 'break', key: `${row}-break` }] : []),
          referenceNode(
            `${row}-ref`,
            'decision',
            item.decision,
            item.decision.label ?? recordId(item.decision),
            item.universe,
          ),
          ...(selection ? [text(`${row}-selection`, selection)] : []),
        ];
      }),
    });
  }
  if (inputs.length) {
    children.push(section('inputs', `Source data (${inputs.length})`), {
      type: 'paragraph',
      key: `${key}-input-list`,
      children: inputs.flatMap(({ input, name }, position) => [
        ...(position ? [text(`${key}-${input.ref}-comma`, ', ')] : []),
        referenceNode(`${key}-${input.ref}`, 'input', input, name),
      ]),
    });
  }
  return { type: 'details', key, class: 'astra-output__provenance', children };
}

function ProvenanceDrawer({
  output,
  index,
  activeAnalysis,
  universe,
}: {
  output: Output;
  index: ResolvedAnalysisIndex;
  activeAnalysis: Analysis;
  universe: string | undefined;
}) {
  // The SDK trace keeps every dependency route, so compute it once per output.
  const drawer = React.useMemo(
    () =>
      provenanceNode(
        output,
        traceOutputProvenance(index, activeAnalysis, output, universe),
      ),
    [index, activeAnalysis, output, universe],
  );
  return drawer ? <MyST ast={drawer} /> : null;
}

function OutputCaption({ output }: { output: Output }) {
  const caption = output.description ?? output.label;
  return caption ? (
    <p>
      <Prose text={caption} field="description" />
    </p>
  ) : null;
}

export interface AstraOutputProps {
  node: GenericNode;
}

/**
 * A placed output keeps the artifact MySTRA embedded, as stock MyST renders
 * it, and gains the decisions and source data it was built from.
 */
export function AstraOutput({ node }: AstraOutputProps): React.ReactElement {
  const located = useAstraRecord(node, 'output');
  if (!located) {
    return <NeutralNode node={node} recognitionClass="astra-output" />;
  }

  const { publication, universe, record: output } = located;
  const subtype =
    subtypeOf(node) === 'unknown' && output.type === 'metric'
      ? 'metric'
      : subtypeOf(node);
  const metric = subtype === 'metric' ? metricFromChildren(node) : undefined;
  const classes = new Set([
    'astra-output',
    ...(subtype !== 'unknown' ? [`astra-output--${subtype}`] : []),
    ...nodeClassName(node).split(/\s+/).filter(Boolean),
  ]);

  return (
    <div
      className={[...classes].join(' ')}
      id={nodeHtmlId(node) ?? (node as { id?: string }).id}
    >
      {metric ? (
        <div className="astra-placed astra-ui astra-isolate not-prose">
          <ArtifactPreview output={output} preview={metric} />
        </div>
      ) : node.children?.length ? (
        <MyST ast={node.children} />
      ) : (
        <OutputCaption output={output} />
      )}
      <ProvenanceDrawer
        output={output}
        index={publication.index}
        activeAnalysis={publication.activeAnalysis}
        universe={universe}
      />
    </div>
  );
}

export default AstraOutput;
