import * as React from 'react';
import type { GenericNode } from 'myst-common';

import { AstraPlacedDecision } from '../preview';
import {
  NeutralNode,
  useAstraRecord,
} from '../rendererUtils';

/** A placed decision: its rationale, its options and the evidence behind it, one view at a time. */
export const AstraDecision: React.FC<{ node: GenericNode }> = ({ node }) => {
  const located = useAstraRecord(node, 'decision');
  if (!located)
    return <NeutralNode node={node} recognitionClass="astra-decision" />;

  const { publication, universe, record, analysis } = located;
  return (
    <AstraPlacedDecision
      node={node}
      publication={publication}
      universeRef={universe}
      record={record}
      analysis={analysis}
    />
  );
};

export default AstraDecision;
