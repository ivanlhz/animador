import { useState, type MouseEvent } from 'react';
import { HierarchyContextMenu, type ContextMenuState } from './HierarchyContextMenu';
import { isContainer, lockedNodeIds } from '../../model/tree';
import type { SceneNode } from '../../model/types';
import { editorStore, useActiveArtboard, useEditor } from '../../store/useEditor';
import { Icon } from '../common/icons';
import { TAIL_DROP, useHierarchyDrag } from './useHierarchyDrag';
import { useHierarchySelection } from './useHierarchySelection';

const GEOMETRY_ICONS = { rectangle: 'rectangle', ellipse: 'ellipse', polygon: 'polygon', star: 'star', path: 'pen', text: 'text' } as const;

function nodeIcon(node: SceneNode) {
  if (node.type === 'image') return 'image';
  if (node.type === 'bone') return 'bone';
  return node.type === 'group' ? 'group' : GEOMETRY_ICONS[node.geometry.kind];
}

/** Sangría por nivel y posición del triángulo de la primera columna. */
const INDENT = 14;
const BASE = 6;
const rowPadding = (depth: number) => BASE + depth * INDENT;

/** Guías verticales finas: una por cada nivel que cuelga del artboard, centradas bajo el triángulo del padre. */
function Guides({ depth }: { depth: number }) {
  return (
    <>
      {Array.from({ length: depth }, (_, i) => (
        <span key={i} className="tree__guide" style={{ left: rowPadding(i) + 7 }} />
      ))}
    </>
  );
}

function Twisty({ open, label, onToggle }: { open: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      className={`tree__toggle tree__twisty ${open ? 'tree__twisty--open' : ''}`}
      aria-label={label}
      aria-expanded={open}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
        <path d="M2 1l4 3-4 3z" fill="currentColor" />
      </svg>
    </button>
  );
}

export function HierarchyPanel() {
  const document = useEditor((s) => s.history.present);
  const artboard = useActiveArtboard();
  const selection = useEditor((s) => s.selection);
  const artboardSelected = useEditor((s) => s.artboardSelected);
  const editingVertices = useEditor((s) => s.vertexEdit?.nodeId ?? null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const lockedIds = lockedNodeIds(artboard);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const drag = useHierarchyDrag();

  const onSelect = useHierarchySelection(collapsed);

  const onContextMenu = (event: MouseEvent, nodeId: string) => {
    event.preventDefault();
    // Como en Rive: el menú actúa sobre la selección; si la fila no está en ella, pasa a ser la selección.
    if (!selection.includes(nodeId)) editorStore.select([nodeId]);
    setMenu({ x: event.clientX, y: event.clientY, nodeId });
  };

  const toggleCollapsed = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const renderNodes = (nodes: SceneNode[], depth: number) =>
    // Arriba lo que se pinta encima, como en Rive.
    [...nodes].reverse().map((node) => {
      const isGroup = isContainer(node);
      const locked = lockedIds.has(node.id);
      const inherited = locked && !node.locked;
      const expanded = isGroup && !collapsed.has(node.id) && node.children.length > 0;
      const dropClass = drag.target?.nodeId === node.id ? `tree__row--drop-${drag.target.position}` : '';
      return (
        <li key={node.id}>
          <div
            className={`tree__row ${selection.includes(node.id) ? 'tree__row--selected' : ''} ${dropClass} ${drag.dragging === node.id ? 'tree__row--dragging' : ''} ${node.visible ? '' : 'tree__hidden'} ${editingVertices === node.id ? 'tree__row--vertices' : ''}`}
            data-editing-vertices={editingVertices === node.id ? 'true' : undefined}
            style={{ paddingLeft: rowPadding(depth), ['--indent' as string]: `${rowPadding(depth)}px` }}
            onClick={(event) => onSelect(event, node.id)}
            onDoubleClick={() => setRenaming(node.id)}
            onContextMenu={(event) => onContextMenu(event, node.id)}
            title="Doble clic para renombrar. Arrastra para reordenar o meter en un grupo o colgar de un hueso"
            {...drag.rowProps(node.id, isGroup, expanded)}
          >
            <Guides depth={depth} />
            {isGroup ? (
              <Twisty open={!collapsed.has(node.id)} label={collapsed.has(node.id) ? 'Expandir' : 'Contraer'} onToggle={() => toggleCollapsed(node.id)} />
            ) : (
              <span className="tree__twisty-space" />
            )}
            <span className="tree__icon">
              <Icon name={nodeIcon(node)} size={13} />
            </span>
            <span className="tree__name">
              {renaming === node.id ? (
                <input
                  autoFocus
                  defaultValue={node.name}
                  onClick={(event) => event.stopPropagation()}
                  onBlur={(event) => {
                    editorStore.renameNode(node.id, event.target.value);
                    setRenaming(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                    if (event.key === 'Escape') setRenaming(null);
                  }}
                />
              ) : (
                node.name
              )}
            </span>
            {editingVertices === node.id && (
              <span className="tree__chip" title="Edit Vertices activo: Esc o Enter para salir">
                vértices
              </span>
            )}
            <button
              className={`tree__toggle tree__action ${node.visible ? '' : 'tree__action--on'}`}
              title={node.visible ? 'Ocultar' : 'Mostrar'}
              aria-label={node.visible ? 'Ocultar' : 'Mostrar'}
              onClick={(event) => {
                event.stopPropagation();
                editorStore.toggleVisibility(node.id);
              }}
            >
              <Icon name={node.visible ? 'eye' : 'eyeOff'} size={14} />
            </button>
            <button
              className={`tree__toggle tree__action tree__lock ${locked ? 'tree__lock--on tree__action--on' : ''} ${inherited ? 'tree__lock--inherited' : ''}`}
              title={inherited ? 'Bloqueada por su grupo: desbloquea el grupo para editarla' : locked ? 'Desbloquear' : 'Bloquear'}
              aria-label={locked ? 'Desbloquear' : 'Bloquear'}
              aria-pressed={locked}
              disabled={inherited}
              onClick={(event) => {
                event.stopPropagation();
                editorStore.toggleLock(node.id);
              }}
            >
              <Icon name={locked ? 'lock' : 'unlock'} size={14} />
            </button>
          </div>
          {isGroup && !collapsed.has(node.id) && node.children.length > 0 && <ul className="tree">{renderNodes(node.children, depth + 1)}</ul>}
        </li>
      );
    });

  return (
    <div className="panel panel--flush">
      <ul className="tree">
        {document.artboards.map((board) => (
          <li key={board.id}>
            <div
              className={`tree__row tree__row--artboard ${board.id === artboard.id && artboardSelected ? 'tree__row--selected' : ''}`}
              onClick={() => {
                if (board.id !== artboard.id) editorStore.setActiveArtboard(board.id);
                editorStore.selectArtboard();
              }}
              title="Artboard. Clic para activarlo y ver sus propiedades en el Inspector"
            >
              <Twisty open={!collapsed.has(board.id)} label={collapsed.has(board.id) ? 'Expandir artboard' : 'Contraer artboard'} onToggle={() => toggleCollapsed(board.id)} />
              <span className="tree__icon">
                <Icon name="artboard" size={13} />
              </span>
              <span className="tree__name">{board.name}</span>
              <span className="tree__meta">
                {board.width}×{board.height}
              </span>
            </div>
            {board.id === artboard.id &&
              !collapsed.has(board.id) &&
              (board.children.length ? (
                <>
                  <ul className="tree">{renderNodes(board.children, 1)}</ul>
                  <div className={`tree__tail ${drag.target?.nodeId === TAIL_DROP ? 'tree__tail--drop' : ''}`} {...drag.tailProps} />
                </>
              ) : (
                <p className="empty">Vacío. Dibuja con R (Rectangle), O (Ellipse) o P (Pen), importa un SVG o una imagen desde File o arrastra un PNG al Stage.</p>
              ))}
          </li>
        ))}
      </ul>
      {menu && <HierarchyContextMenu menu={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
