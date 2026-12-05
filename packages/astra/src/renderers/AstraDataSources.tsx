import * as React from 'react';
import { Prose } from '@astra-spec/ui/primitives';
import { outputResult, recordId } from '@astra-spec/ui/model';
import type { GenericNode } from 'myst-common';

import {
  astraNodeMetadata,
  NeutralNode,
  nodeClassName,
  nodeHtmlId,
  requestUniverse,
  stringMetadata,
  useAstraRequest,
} from '../rendererUtils';
import type { AstraPublication } from '../publication/AstraPublicationProvider';

type Registry = 'inputs' | 'outputs';

interface Row {
  id: string;
  anchorId?: string;
  label?: string;
  /** An output's type; an input's repository path. */
  kind: string;
  description?: string;
  /** Where an output's bytes come from: its command or artifact URL. */
  source?: string;
}

function registryOf(node: GenericNode): Registry | undefined {
  const classes = new Set(nodeClassName(node).split(/\s+/).filter(Boolean));
  if (classes.has('astra-outputs')) return 'outputs';
  if (classes.has('astra-inputs')) return 'inputs';
  return undefined;
}

function glyphModifier(registry: Registry, type?: string): string {
  if (registry === 'inputs') return 'input';
  if (type === 'table') return 'table';
  if (type === 'metric') return 'metric';
  return 'figure';
}

/** Join registry data rows in neutral AST order; the table has no scope identity. */
function rowsFor(
  publication: AstraPublication,
  node: GenericNode,
  registry: Registry,
): Row[] | undefined {
  const dataRows = (node.children ?? []).slice(1);
  if (!dataRows.length) return undefined;
  const rows: Row[] = [];

  for (const row of dataRows) {
    const metadata = astraNodeMetadata(row);
    const expectedKind = registry === 'inputs' ? 'input' : 'output';
    const ref = stringMetadata(metadata, 'ref');
    if (metadata?.kind !== expectedKind || !ref) return undefined;
    const entry = publication.index.elementByRef.get(ref);

    if (registry === 'inputs') {
      if (entry?.collection !== 'inputs') return undefined;
      const record = entry.element;
      rows.push({
        id: recordId(record),
        anchorId: nodeHtmlId(row),
        label: record.label,
        kind: record.path,
        description: record.description,
      });
    } else {
      if (entry?.collection !== 'outputs') return undefined;
      const record = entry.element;
      const request = requestUniverse(publication, metadata);
      const result = request
        ? outputResult(publication.index, record, request.universe)
        : undefined;
      if (!result) return undefined;
      rows.push({
        id: recordId(record),
        anchorId: nodeHtmlId(row),
        label: record.label,
        kind: record.type,
        description: record.description,
        source: result.command ?? publication.artifactUrls.get(result.id),
      });
    }
  }
  return rows;
}

export const AstraDataSources: React.FC<{ node: GenericNode }> = ({ node }) => {
  const publication = useAstraRequest(astraNodeMetadata(node))?.publication;
  const registry = registryOf(node);
  const className = nodeClassName(node);

  const rows =
    publication && registry ? rowsFor(publication, node, registry) : undefined;

  if (!publication || !registry || !rows?.length) {
    return (
      <NeutralNode
        node={node}
        recognitionClass={['astra-inputs', 'astra-outputs']}
      />
    );
  }

  const prefix = registry === 'inputs' ? 'input' : 'output';
  const heading = registry === 'inputs' ? 'Inputs' : 'Outputs';
  return (
    <div className="astra-registry-scroll">
      <table className={className || `astra-${registry}`}>
        <caption>{heading}</caption>
        <thead>
          <tr>
            <th scope="col">{registry === 'inputs' ? 'Input' : 'Output'}</th>
            <th scope="col">{registry === 'inputs' ? 'Path' : 'Type'}</th>
            <th scope="col">Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const expectedAnchor = `${prefix}-${row.id}`;
            const anchor =
              row.anchorId ??
              (publication.placedIdentifiers.has(expectedAnchor)
                ? expectedAnchor
                : undefined);
            return (
              <tr key={row.id} id={row.anchorId}>
                <td>
                  <span
                    className={`astra-type-glyph astra-type-glyph--${glyphModifier(
                      registry,
                      row.kind,
                    )}`}
                    aria-hidden="true"
                  />
                  {anchor ? (
                    <a className="astra-id" href={`#${anchor}`}>
                      {row.id}
                    </a>
                  ) : (
                    <span className="astra-id">{row.id}</span>
                  )}
                  {row.label ? <span> {row.label}</span> : null}
                </td>
                <td>
                  {registry === 'inputs' ? (
                    <code className="astra-ds__path">{row.kind}</code>
                  ) : (
                    row.kind
                  )}
                </td>
                <td>
                  {row.description ? (
                    <span>
                      <Prose text={row.description} field="description" />
                    </span>
                  ) : null}
                  {row.source ? (
                    <code className="astra-ds__source">{row.source}</code>
                  ) : !row.description ? (
                    '—'
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default AstraDataSources;
