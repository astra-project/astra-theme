import * as React from 'react';
import type { GenericNode } from 'myst-common';

import { AstraPlacedRecord } from '../preview';
import {
  NeutralNode,
  useAstraAnalysis,
} from '../rendererUtils';

/** MySTRA's neutral card carries its label in `title`, while the stock React
 * card renderer consumes a `cardTitle` child. Preserve that readable fallback
 * if publication enrichment is unavailable. */
function readableNeutralCard(node: GenericNode): GenericNode {
  const title = (node as GenericNode & { title?: unknown }).title;
  if (node.children?.length || typeof title !== 'string' || !title.trim()) {
    return node;
  }
  return {
    ...node,
    children: [
      {
        type: 'cardTitle',
        key: 'astra-neutral-subanalysis-title',
        children: [
          {
            type: 'text',
            key: 'astra-neutral-subanalysis-title-text',
            value: title,
          },
        ],
      },
    ],
  } as GenericNode;
}

/** Placed analysis navigation card backed by data.astra.analysisKey. */
export const AstraSubanalysis: React.FC<{ node: GenericNode }> = ({ node }) => {
  const located = useAstraAnalysis(node);
  if (!located) {
    return (
      <NeutralNode
        node={readableNeutralCard(node)}
        recognitionClass="astra-subanalysis"
      />
    );
  }

  const { publication, universe, analysis, href } = located;
  return (
    <AstraPlacedRecord
      node={node}
      recognitionClass="astra-subanalysis"
      publication={publication}
      universeRef={universe}
      entry={{ kind: 'analysis', analysis, ...(href ? { href } : {}) }}
    />
  );
};

export default AstraSubanalysis;
