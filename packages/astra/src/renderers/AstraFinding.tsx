import * as React from 'react';
import {
  getEvidenceOutput,
  type Insight,
  type ResolvedAnalysisIndex,
} from '@astra-spec/sdk/reports';
import { recordId } from '@astra-spec/ui/model';
import { Prose } from '@astra-spec/ui/primitives';
import type { GenericNode } from 'myst-common';

import {
  BlockKindLabel,
  displayScope,
  NeutralNode,
  nodeClassName,
  nodeHtmlId,
  useAstraRecord,
} from '../rendererUtils';

export interface AstraFindingProps {
  node: GenericNode;
}

function nodeText(node: GenericNode): string {
  if (typeof node.value === 'string') return node.value;
  return (node.children ?? []).map(nodeText).join(' ');
}

function normalizedProse(value: string): string {
  return value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** MySTRA keeps authored show/hide choices only in the neutral subtree. */
function neutralIncludes(node: GenericNode, value: string): boolean {
  const expected = normalizedProse(value);
  return (
    Boolean(expected) && normalizedProse(nodeText(node)).includes(expected)
  );
}

function isNeutralScopeNode(node: GenericNode, scope: string): boolean {
  const expected = normalizedProse(`Scope: ${scope}`);
  return (
    node.type === 'paragraph' &&
    Boolean(node.children?.some((part) => part.type === 'emphasis')) &&
    normalizedProse(nodeText(node)) === expected
  );
}

function neutralIncludesScope(node: GenericNode, scope: string): boolean {
  return (node.children ?? []).some((child) =>
    isNeutralScopeNode(child, scope),
  );
}

/**
 * A Markdown source string cannot be compared losslessly with its rendered
 * MDAST text (entities and reference definitions are two common examples).
 * If unmatched body nodes remain, preserve the authored neutral subtree
 * instead of guessing that the description was hidden and silently dropping it.
 */
function descriptionVisibilityIsUncertain(
  node: GenericNode,
  scope?: string,
): boolean {
  return (node.children ?? []).some(
    (child) =>
      child.type !== 'heading' && !(scope && isNeutralScopeNode(child, scope)),
  );
}

/** The description's text also occurs in another part MySTRA may render. */
function descriptionVisibilityIsAmbiguous(
  record: Insight,
  index: ResolvedAnalysisIndex,
): boolean {
  if (!record.description) return false;
  const description = normalizedProse(record.description);
  const competingText = [record.claim, record.scope];
  record.evidence.forEach((evidence, position) => {
    competingText.push(evidence.quote?.exact, evidence.doi, evidence.artifact);
    const output = getEvidenceOutput(index, record.ref, position);
    if (output) {
      competingText.push(recordId(output), output.label, output.description);
    }
  });
  return competingText.some(
    (value) => value && normalizedProse(value).includes(description),
  );
}

/** Preserve the placed finding card while sourcing its content from the SDK. */
export function AstraFinding({ node }: AstraFindingProps): React.ReactElement {
  const located = useAstraRecord(node, 'finding');
  const rootClass = nodeClassName(node, 'astra-finding');

  if (!located) {
    return <NeutralNode node={node} recognitionClass="astra-finding" />;
  }

  const { publication, universe, record } = located;
  const scope = displayScope(record.scope, universe);
  const hasNeutralFallback = Boolean(node.children?.length);
  const descriptionAppearsInNeutral = Boolean(
    record.description &&
      hasNeutralFallback &&
      neutralIncludes(node, record.description),
  );
  if (
    hasNeutralFallback &&
    record.description &&
    (descriptionVisibilityIsAmbiguous(record, publication.index) ||
      (!descriptionAppearsInNeutral &&
        descriptionVisibilityIsUncertain(node, record.scope)))
  ) {
    return <NeutralNode node={node} recognitionClass="astra-finding" />;
  }
  const showScope = Boolean(
    record.scope &&
      (!hasNeutralFallback || neutralIncludesScope(node, record.scope)),
  );
  const showDescription = Boolean(
    record.description && (!hasNeutralFallback || descriptionAppearsInNeutral),
  );
  return (
    <div className={rootClass} id={nodeHtmlId(node)}>
      <BlockKindLabel kind="finding" className="astra-finding__kind" />
      <div className="astra-finding__claim">
        <Prose text={record.claim} field="claim" />
      </div>
      {showScope && scope ? (
        <span className="astra-scope-chip">
          <Prose text={scope} />
        </span>
      ) : null}
      {showDescription && record.description ? (
        <div className="astra-finding__description">
          <Prose text={record.description} field="description" />
        </div>
      ) : null}
    </div>
  );
}

export default AstraFinding;
