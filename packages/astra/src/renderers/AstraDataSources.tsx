import * as React from 'react';
import type { GenericNode } from 'myst-common';

import {
  astraNodeMetadata,
  NeutralNode,
  stringMetadata,
} from '../rendererUtils';

const REGISTRY_KINDS = new Set(['input', 'output']);

/**
 * The record a registry row lists, as the inline token MySTRA writes for it in
 * prose: the row's own request, around the id the neutral table prints.
 */
function referenceCell(row: GenericNode): GenericNode | undefined {
  const metadata = astraNodeMetadata(row);
  const kind = stringMetadata(metadata, 'kind');
  const [cell, ...cells] = row.children ?? [];
  if (!cell || !kind || !REGISTRY_KINDS.has(kind)) return undefined;
  if (!stringMetadata(metadata, 'ref')) return undefined;
  // The neutral id is bold; a token already stands out.
  const [only] = cell.children ?? [];
  const label =
    cell.children?.length === 1 && only?.type === 'strong'
      ? only.children
      : cell.children;
  return {
    ...row,
    children: [
      {
        ...cell,
        children: [
          {
            type: 'span',
            key: `${cell.key ?? row.key}-ref`,
            // An id is one word: it stays on the line of its kind glyph.
            class: `astra-ref astra-ref--${kind} whitespace-nowrap`,
            data: { astra: metadata },
            children: label,
          },
        ],
      },
      ...cells,
    ],
  };
}

/**
 * A registry (`:::{astra} inputs` / `outputs`) stays the stock MyST table. Each
 * row's id becomes the record's reference, which previews and opens it like any
 * other; the inline renderer leaves a row it cannot resolve as plain text.
 */
export const AstraDataSources: React.FC<{ node: GenericNode }> = ({ node }) => {
  const table = React.useMemo(
    () => ({
      ...node,
      children: node.children?.map((row) => referenceCell(row) ?? row),
    }),
    [node],
  );
  return (
    <NeutralNode
      node={table}
      recognitionClass={['astra-inputs', 'astra-outputs']}
    />
  );
};

export default AstraDataSources;
