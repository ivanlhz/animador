import { isContainer } from '../../model/tree';
import type { SceneNode } from '../../model/types';
import { useActiveArtboard } from '../../store/useEditor';

/** Capas en el orden de Hierarchy con su profundidad, para las listas de target. */
export function flattenWithDepth(nodes: SceneNode[], depth = 0): { node: SceneNode; depth: number }[] {
  return nodes.flatMap((node) => [{ node, depth }, ...(isContainer(node) ? flattenWithDepth(node.children, depth + 1) : [])]);
}

interface NodeSelectProps {
  value: string | null;
  onChange: (nodeId: string | null) => void;
  label: string;
  /** Capas que no se ofrecen como target (la elegida ahora se conserva para que se vea). */
  exclude?: (nodeId: string) => boolean;
  /** Ofrece el artboard como target (los listeners lo admiten, las restricciones y Align Target no). */
  allowArtboard?: boolean;
}

/** Desplegable con las capas del artboard activo; vacío = sin target. */
export function NodeSelect({ value, onChange, label, exclude, allowArtboard }: NodeSelectProps) {
  const artboard = useActiveArtboard();
  return (
    <select className="select" aria-label={label} value={value ?? ''} onChange={(event) => onChange(event.target.value || null)}>
      <option value="">Sin target</option>
      {allowArtboard && <option value={artboard.id}>{`${artboard.name} (artboard)`}</option>}
      {flattenWithDepth(artboard.children)
        .filter(({ node }) => node.id === value || !exclude?.(node.id))
        .map(({ node, depth }) => (
          <option key={node.id} value={node.id}>
            {`${'  '.repeat(depth)}${node.name}`}
          </option>
        ))}
    </select>
  );
}
