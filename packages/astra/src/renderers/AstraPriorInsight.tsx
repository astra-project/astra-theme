import * as React from 'react';
import type { GenericNode } from 'myst-common';

import { AstraPlacedRecord } from '../preview';
import {
  NeutralNode,
  useAstraRecord,
} from '../rendererUtils';

/** A placed prior insight: its claim, the exact quote and the paper it cites. */
export const AstraPriorInsight: React.FC<{ node: GenericNode }> = ({
  node,
}) => {
  const located = useAstraRecord(node, 'prior_insight');
  if (!located) {
    return <NeutralNode node={node} recognitionClass="astra-prior-insight" />;
  }

  const { publication, universe, record, analysis } = located;
  return (
    <AstraPlacedRecord
      node={node}
      recognitionClass="astra-prior-insight"
      publication={publication}
      universeRef={universe}
      entry={{ kind: 'record', record, analysis }}
    />
  );
};

export default AstraPriorInsight;
