import * as React from 'react';
import type { GenericNode } from 'myst-common';
import { MyST } from 'myst-to-react';

import { nodeClassName } from '../rendererUtils';

/** The class every inline ASTRA token carries, a value among them. */
export const TOKEN_CLASS = 'astra-ref';

function isToken(node: GenericNode): boolean {
  return (
    node.type === 'span' &&
    nodeClassName(node).split(/\s+/).includes(TOKEN_CLASS)
  );
}

/** The node, with each ASTRA token below it replaced by what the token shows. */
export function withoutTokens(node: GenericNode): GenericNode {
  if (!node.children) return node;
  return {
    ...node,
    children: node.children.flatMap((child) =>
      isToken(child)
        ? (withoutTokens(child).children ?? [])
        : [withoutTokens(child)],
    ),
  };
}

/**
 * A link the author set around an ASTRA token: `[{astra:value}`…`](#table)`.
 * There the link is the reference. A token that opened its own preview and
 * record would be a control inside a control, and a click would do both; so
 * the token keeps the text MySTRA resolved for it, and the stock renderer
 * draws the link. Without its tokens the link no longer selects this renderer.
 */
export const AstraLink: React.FC<{ node: GenericNode; className?: string }> = ({
  node,
  className,
}) => {
  const plain = React.useMemo(() => withoutTokens(node), [node]);
  return <MyST ast={plain} className={className} />;
};

export default AstraLink;
