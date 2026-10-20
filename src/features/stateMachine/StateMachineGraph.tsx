import type { PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { graphEdges, isFixedState } from '../../model/stateMachine';
import type { LayerState, StateMachineLayer } from '../../model/types';
import { editorStore, useActiveArtboard, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { draftEnd, EDGE_INDICATOR_RADIUS, edgeGeometry, graphExtent, HANDLE_SIZE, NODE_HEIGHT, NODE_WIDTH, restingHandlePoint } from './graphGeometry';
import type { useGraphInteraction } from './useGraphInteraction';

const FIXED_LABELS = { entry: LABELS.entry, anyState: LABELS.anyState, exit: LABELS.exit } as const;

function stateTitle(state: LayerState): string {
  return state.kind === 'animation' ? state.name : FIXED_LABELS[state.kind].text;
}

type Interaction = ReturnType<typeof useGraphInteraction>;

/** Lienzo del Graph: estados, flechas, asas y menú del clic derecho. La interacción la lleva useGraphInteraction (la comparte con la barra). */
export function StateMachineGraph({ layer, interaction }: { layer: StateMachineLayer; interaction: Interaction }) {
  const artboard = useActiveArtboard();
  const selectedStates = useEditor((s) => s.graphStates);
  const selectedTransitions = useEditor((s) => s.graphTransitions);
  const live = useEditor((s) => s.smPlayback?.snapshot.layers.find((l) => l.layerId === layer.id) ?? null);
  const { canvasRef, menuRef, connect, marquee, handle, menu, menuPlacement, addStateFromMenu, onNodePointerDown, onHandlePointerDown, canvasHandlers } = interaction;
  const states = new Map(layer.states.map((s) => [s.id, s]));
  const extent = graphExtent(layer.states.map((s) => s.position));
  const edges = graphEdges(layer);
  const onlyFixed = layer.states.every(isFixedState);
  const withExits = new Set(layer.transitions.map((t) => t.fromId));
  // Sobre un destino válido la flecha provisional se engancha a su borde.
  const draftTarget = connect?.valid && connect.targetId ? states.get(connect.targetId) : undefined;
  const draftTip = connect ? (draftTarget ? draftEnd(connect.from, draftTarget.position) : connect.to) : null;

  return (
    <div className="sm-graph" aria-label={LABELS.stateMachineGraph.text} title={LABELS.stateMachineGraph.hint}>
      <div ref={canvasRef} className={`sm-graph__canvas ${connect ? 'sm-graph__canvas--connecting' : ''}`} style={{ width: extent.width, height: extent.height }} {...canvasHandlers}>
        {onlyFixed && <p className="sm-graph__hint">{LABELS.graphEmptyHint.text}</p>}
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
            const { start, end, mid, angle } = edgeGeometry(from.position, to.position, edge.bidirectional);
            const selected = edge.transitionIds.some((id) => selectedTransitions.includes(id));
            const active = live?.transitionId ? edge.transitionIds.includes(live.transitionId) : false;
            const variant = active ? '--active' : selected ? '--selected' : '';
            const d = `M${start[0]} ${start[1]}L${end[0]} ${end[1]}`;
            const select = (event: ReactPointerEvent) => {
              event.stopPropagation();
              if (event.shiftKey) editorStore.toggleGraphTransition(edge.transitionIds[0]);
              else editorStore.selectGraph({ kind: 'transition', id: edge.transitionIds[0] });
            };
            const count = edge.transitionIds.length;
            return (
              <g key={`${edge.fromId}>${edge.toId}`} className={`sm-edge sm-edge${variant}`} data-from={edge.fromId} data-to={edge.toId}>
                <path className="sm-edge__hit" d={d} onPointerDown={select}>
                  <title>{`${stateTitle(from)} → ${stateTitle(to)}${count > 1 ? ` (${count} transiciones, lógica OR)` : ''}`}</title>
                </path>
                <path className="sm-edge__line" d={d} markerEnd={`url(#sm-arrow${variant})`} />
                <g className="sm-edge__indicator" transform={`translate(${mid[0]} ${mid[1]})`} onPointerDown={select}>
                  <circle r={EDGE_INDICATOR_RADIUS} />
                  {count > 1 ? (
                    <text className="sm-edge__count" textAnchor="middle" dy="0.35em">
                      {count}
                    </text>
                  ) : (
                    <path className="sm-edge__direction" d="M-3 -4L3 0L-3 4" transform={`rotate(${angle})`} />
                  )}
                </g>
              </g>
            );
          })}
          {connect && draftTip && <path className={`sm-edge__draft ${connect.valid ? 'sm-edge__draft--valid' : ''}`} d={`M${connect.from[0]} ${connect.from[1]}L${draftTip[0]} ${draftTip[1]}`} markerEnd="url(#sm-arrow--selected)" />}
        </svg>

        {layer.states.map((state) => {
          const selected = selectedStates.includes(state.id);
          const active = live?.stateId === state.id;
          const leaving = live?.fromStateId === state.id;
          const dropTarget = connect?.targetId === state.id ? (connect.valid ? 'sm-node--drop-target' : 'sm-node--drop-invalid') : '';
          const animation = state.kind === 'animation' ? artboard.animations.find((a) => a.id === state.animationId) : undefined;
          const duration = animation ? animation.durationFrames / animation.fps : 0;
          const progress = active && duration > 0 && live ? (live.time / duration) % 1 : 0;
          // Asa fija: en el estado seleccionado y, a media opacidad, en los que aún no tienen salidas.
          const resting = state.kind !== 'exit' && handle?.stateId !== state.id && connect?.fromId !== state.id && (selected || !withExits.has(state.id));
          return (
            <div
              key={state.id}
              data-state-id={state.id}
              data-state-kind={state.kind}
              className={`sm-node sm-node--${state.kind} ${selected ? 'sm-node--selected' : ''} ${active ? 'sm-node--active' : ''} ${leaving ? 'sm-node--leaving' : ''} ${dropTarget}`}
              style={{ left: state.position[0], top: state.position[1], width: NODE_WIDTH, height: NODE_HEIGHT }}
              title={state.kind === 'animation' ? `${state.name}${animation ? ` · ${animation.name}` : ' · sin animación'}` : FIXED_LABELS[state.kind].hint}
              onPointerDown={(event) => onNodePointerDown(event, state.id)}
            >
              <span className="sm-node__name">{stateTitle(state)}</span>
              {state.kind === 'animation' && !animation && <span className="sm-node__meta">sin animación</span>}
              {active && state.kind === 'animation' && <span className="sm-node__progress" style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }} />}
              {resting && (
                <span
                  className={`sm-node__handle ${selected ? '' : 'sm-node__handle--idle'}`}
                  data-handle-for={state.id}
                  title={LABELS.transitionHandle.hint}
                  onPointerDown={(event) => onHandlePointerDown(event, { stateId: state.id, at: restingHandlePoint(state.position) })}
                />
              )}
            </div>
          );
        })}

        {marquee && (
          <div
            className="sm-graph__marquee"
            style={{ left: Math.min(marquee.from[0], marquee.to[0]), top: Math.min(marquee.from[1], marquee.to[1]), width: Math.abs(marquee.to[0] - marquee.from[0]), height: Math.abs(marquee.to[1] - marquee.from[1]) }}
          />
        )}

        {handle && (
          <span
            className="sm-graph__handle"
            data-handle-for={handle.stateId}
            title={LABELS.transitionHandle.hint}
            style={{ left: handle.at[0] - HANDLE_SIZE / 2, top: handle.at[1] - HANDLE_SIZE / 2, width: HANDLE_SIZE, height: HANDLE_SIZE }}
            onPointerDown={(event) => onHandlePointerDown(event, handle)}
          />
        )}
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
