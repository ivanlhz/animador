import { createPortal } from 'react-dom';
import { graphEdges } from '../../model/stateMachine';
import type { LayerState, StateMachineLayer } from '../../model/types';
import { editorStore, useActiveArtboard, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { edgeGeometry, graphExtent, NODE_HEIGHT, NODE_WIDTH } from './graphGeometry';
import { useGraphInteraction } from './useGraphInteraction';

const FIXED_LABELS = { entry: LABELS.entry, anyState: LABELS.anyState, exit: LABELS.exit } as const;

function stateTitle(state: LayerState): string {
  return state.kind === 'animation' ? state.name : FIXED_LABELS[state.kind].text;
}

export function StateMachineGraph({ layer }: { layer: StateMachineLayer }) {
  const artboard = useActiveArtboard();
  const selection = useEditor((s) => s.graphSelection);
  const live = useEditor((s) => s.smPlayback?.snapshot.layers.find((l) => l.layerId === layer.id) ?? null);
  const { canvasRef, menuRef, connect, menu, menuPlacement, addStateFromMenu, onNodePointerDown, onHandlePointerDown, canvasHandlers } = useGraphInteraction(layer);
  const states = new Map(layer.states.map((s) => [s.id, s]));
  const extent = graphExtent(layer.states.map((s) => s.position));
  const edges = graphEdges(layer);
  const connectFrom = connect ? states.get(connect.fromId) : undefined;

  return (
    <div className="sm-graph" aria-label={LABELS.stateMachineGraph.text} title={LABELS.stateMachineGraph.hint}>
      <div ref={canvasRef} className="sm-graph__canvas" style={{ width: extent.width, height: extent.height }} {...canvasHandlers}>
        <svg className="sm-graph__edges" width={extent.width} height={extent.height} aria-hidden="true">
          <defs>
            {['', '--selected', '--active'].map((variant) => (
              <marker key={variant} id={`sm-arrow${variant}`} className={`sm-arrow${variant}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" />
              </marker>
            ))}
          </defs>
          {edges.map((edge) => {
            const from = states.get(edge.fromId);
            const to = states.get(edge.toId);
            if (!from || !to) return null;
            const { start, end, mid } = edgeGeometry(from.position, to.position, edge.bidirectional);
            const selected = selection?.kind === 'transition' && edge.transitionIds.includes(selection.id);
            const active = live?.transitionId ? edge.transitionIds.includes(live.transitionId) : false;
            const variant = active ? '--active' : selected ? '--selected' : '';
            const d = `M${start[0]} ${start[1]}L${end[0]} ${end[1]}`;
            return (
              <g key={`${edge.fromId}>${edge.toId}`} className={`sm-edge sm-edge${variant}`} data-from={edge.fromId} data-to={edge.toId}>
                <path className="sm-edge__hit" d={d} onPointerDown={(event) => {
                  event.stopPropagation();
                  editorStore.selectGraph({ kind: 'transition', id: edge.transitionIds[0] });
                }}>
                  <title>{`${stateTitle(from)} → ${stateTitle(to)}${edge.transitionIds.length > 1 ? ` (${edge.transitionIds.length} transiciones, lógica OR)` : ''}`}</title>
                </path>
                <path className="sm-edge__line" d={d} markerEnd={`url(#sm-arrow${variant})`} />
                {edge.transitionIds.length > 1 && (
                  <g className="sm-edge__count" transform={`translate(${mid[0]} ${mid[1]})`}>
                    <circle r="9" />
                    <text textAnchor="middle" dy="0.35em">
                      {edge.transitionIds.length}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
          {connect && connectFrom && (
            <path className="sm-edge__draft" d={`M${connectFrom.position[0] + NODE_WIDTH} ${connectFrom.position[1] + NODE_HEIGHT / 2}L${connect.to[0]} ${connect.to[1]}`} markerEnd="url(#sm-arrow--selected)" />
          )}
        </svg>

        {layer.states.map((state) => {
          const selected = selection?.kind === 'state' && selection.id === state.id;
          const active = live?.stateId === state.id;
          const leaving = live?.fromStateId === state.id;
          const animation = state.kind === 'animation' ? artboard.animations.find((a) => a.id === state.animationId) : undefined;
          const duration = animation ? animation.durationFrames / animation.fps : 0;
          const progress = active && duration > 0 && live ? (live.time / duration) % 1 : 0;
          return (
            <div
              key={state.id}
              data-state-id={state.id}
              data-state-kind={state.kind}
              className={`sm-node sm-node--${state.kind} ${selected ? 'sm-node--selected' : ''} ${active ? 'sm-node--active' : ''} ${leaving ? 'sm-node--leaving' : ''}`}
              style={{ left: state.position[0], top: state.position[1], width: NODE_WIDTH, height: NODE_HEIGHT }}
              title={state.kind === 'animation' ? `${state.name}${animation ? ` · ${animation.name}` : ' · sin animación'}` : FIXED_LABELS[state.kind].hint}
              onPointerDown={(event) => onNodePointerDown(event, state.id)}
            >
              <span className="sm-node__name">{stateTitle(state)}</span>
              {state.kind === 'animation' && !animation && <span className="sm-node__meta">sin animación</span>}
              {active && state.kind === 'animation' && <span className="sm-node__progress" style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }} />}
              {state.kind !== 'exit' && (
                <span className="sm-node__handle" title="Arrastra hasta otro estado para crear una transición" onPointerDown={(event) => onHandlePointerDown(event, state.id)} />
              )}
            </div>
          );
        })}
      </div>

      {menu &&
        createPortal(
          <div ref={menuRef} className="menu__list sm-graph__menu" role="menu" style={menuPlacement ? { left: menuPlacement.left, top: menuPlacement.top, maxHeight: menuPlacement.maxHeight ?? undefined } : { left: menu.client[0], top: menu.client[1], visibility: 'hidden' }}>
            <button className="menu__item" onClick={() => addStateFromMenu(null)}>
              Add Empty State
            </button>
            {artboard.animations.length > 0 && <div className="menu__separator" />}
            {artboard.animations.map((animation) => (
              <button key={animation.id} className="menu__item" onClick={() => addStateFromMenu(animation.id)}>
                {`Add State: ${animation.name}`}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
