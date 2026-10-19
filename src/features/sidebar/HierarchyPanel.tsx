import { useState, type MouseEvent } from 'react';
import { HierarchyContextMenu, type ContextMenuState } from './HierarchyContextMenu';
import { lockedNodeIds } from '../../model/tree';
import type { SceneNode } from '../../model/types';
import { editorStore, useActiveArtboard, useEditor } from '../../store/useEditor';
import { Icon } from '../common/icons';
import { TAIL_DROP, useHierarchyDrag } from './useHierarchyDrag';

const TYPE_ICONS: Record<string, string> = {
  group: '▣',
  rectangle: '▭',
  ellipse: '◯',
  polygon: '⬠',
  star: '★',
  path: '✎',
};

function nodeIcon(node: SceneNode): string {
  return node.type === 'group' ? TYPE_ICONS.group : TYPE_ICONS[node.geometry.kind];
}

export function HierarchyPanel() {
  const document = useEditor((s) => s.history.present);
  const artboard = useActiveArtboard();
  const selection = useEditor((s) => s.selection);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const lockedIds = lockedNodeIds(artboard);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const drag = useHierarchyDrag();

  const onSelect = (event: MouseEvent, nodeId: string) => {
    if (event.shiftKey || event.ctrlKey || event.metaKey) editorStore.toggleSelection(nodeId);
    else editorStore.select([nodeId]);
  };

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
      const isGroup = node.type === 'group';
      const locked = lockedIds.has(node.id);
      const inherited = locked && !node.locked;
      const expanded = isGroup && !collapsed.has(node.id) && node.children.length > 0;
      const dropClass = drag.target?.nodeId === node.id ? `tree__row--drop-${drag.target.position}` : '';
      return (
        <li key={node.id}>
          <div
            className={`tree__row ${selection.includes(node.id) ? 'tree__row--selected' : ''} ${dropClass} ${node.visible ? '' : 'tree__hidden'}`}
            style={{ paddingLeft: 8 + depth * 16 }}
            onClick={(event) => onSelect(event, node.id)}
            onDoubleClick={() => setRenaming(node.id)}
            onContextMenu={(event) => onContextMenu(event, node.id)}
            title="Doble clic para renombrar. Arrastra para reordenar o meter en un grupo"
            {...drag.rowProps(node.id, isGroup, expanded)}
          >
            {isGroup ? (
              <button
                className="tree__toggle"
                aria-label={collapsed.has(node.id) ? 'Expandir' : 'Contraer'}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleCollapsed(node.id);
                }}
              >
                <Icon name={collapsed.has(node.id) ? 'chevronRight' : 'chevronDown'} size={14} />
              </button>
            ) : (
              <span className="tree__icon">{nodeIcon(node)}</span>
            )}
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
            <button
              className="tree__toggle"
              title={node.visible ? 'Ocultar' : 'Mostrar'}
              aria-label={node.visible ? 'Ocultar' : 'Mostrar'}
              onClick={(event) => {
                event.stopPropagation();
                editorStore.toggleVisibility(node.id);
              }}
            >
              <Icon name={node.visible ? 'eye' : 'eyeOff'} size={15} />
            </button>
            <button
              className={`tree__toggle tree__lock ${locked ? 'tree__lock--on' : ''} ${inherited ? 'tree__lock--inherited' : ''}`}
              title={inherited ? 'Bloqueada por su grupo' : locked ? 'Desbloquear' : 'Bloquear'}
              aria-label={locked ? 'Desbloquear' : 'Bloquear'}
              aria-pressed={locked}
              onClick={(event) => {
                event.stopPropagation();
                editorStore.toggleLock(node.id);
              }}
            >
              <Icon name={locked ? 'lock' : 'unlock'} size={15} />
            </button>
          </div>
          {isGroup && !collapsed.has(node.id) && node.children.length > 0 && <ul className="tree">{renderNodes(node.children, depth + 1)}</ul>}
        </li>
      );
    });

  return (
    <div className="panel">
      <ul className="tree">
        {document.artboards.map((board) => (
          <li key={board.id}>
            <div
              className={`tree__row tree__row--artboard ${board.id === artboard.id && selection.length === 0 ? 'tree__row--selected' : ''}`}
              onClick={() => {
                if (board.id !== artboard.id) editorStore.setActiveArtboard(board.id);
                else editorStore.select([]);
              }}
              title="Artboard. Clic para activarlo y ver sus propiedades en el Inspector"
            >
              <span className="tree__icon">▢</span>
              <span className="tree__name">{board.name}</span>
              <span className="eyebrow">
                {board.width}×{board.height}
              </span>
            </div>
            {board.id === artboard.id &&
              (board.children.length ? (
                <>
                  <ul className="tree">{renderNodes(board.children, 1)}</ul>
                  <div className={`tree__tail ${drag.target?.nodeId === TAIL_DROP ? 'tree__tail--drop' : ''}`} {...drag.tailProps} />
                </>
              ) : (
                <p className="empty">Vacío. Dibuja con R (Rectangle), O (Ellipse) o P (Pen), o importa un SVG desde File.</p>
              ))}
          </li>
        ))}
      </ul>
      {menu && <HierarchyContextMenu menu={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
