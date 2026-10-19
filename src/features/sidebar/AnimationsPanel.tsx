import { useState } from 'react';
import { editorStore, useActiveArtboard, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';

const LOOP_NAMES = { oneShot: LABELS.oneShot.text, loop: LABELS.loopMode.text, pingPong: LABELS.pingPong.text };

export function AnimationsPanel() {
  const artboard = useActiveArtboard();
  const activeId = useEditor((s) => s.activeAnimationId);
  const [renaming, setRenaming] = useState<string | null>(null);

  return (
    <div className="panel">
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <button
          className="btn"
          title={LABELS.addAnimation.hint}
          onClick={() => {
            editorStore.addAnimation();
            editorStore.setMode('animate');
          }}
        >
          {LABELS.addAnimation.text}
        </button>
        <button className="btn" disabled title={LABELS.stateMachine.hint}>
          + {LABELS.stateMachine.text}
        </button>
      </div>
      {artboard.animations.length === 0 && <p className="empty">Este artboard no tiene animaciones. Crea una con + Timeline o aplica un preset.</p>}
      {artboard.animations.map((animation) => (
        <div
          key={animation.id}
          className={`list-row ${animation.id === activeId ? 'list-row--selected' : ''}`}
          onClick={() => {
            editorStore.selectAnimation(animation.id);
            editorStore.setMode('animate');
          }}
          onDoubleClick={() => setRenaming(animation.id)}
          title="Clic para editarla en el Timeline. Doble clic para renombrar"
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            {renaming === animation.id ? (
              <input
                autoFocus
                className="select"
                defaultValue={animation.name}
                onClick={(event) => event.stopPropagation()}
                onBlur={(event) => {
                  const name = event.target.value.trim();
                  if (name) editorStore.updateAnimation(animation.id, { name });
                  setRenaming(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                  if (event.key === 'Escape') setRenaming(null);
                }}
              />
            ) : (
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{animation.name}</div>
            )}
            <div className="list-row__meta">
              {(animation.durationFrames / animation.fps).toFixed(2)} s · {animation.fps} fps · {LOOP_NAMES[animation.loop]}
            </div>
          </div>
          <button
            className="tree__toggle"
            title="Duplicar"
            onClick={(event) => {
              event.stopPropagation();
              editorStore.duplicateAnimation(animation.id);
            }}
          >
            <Icon name="copy" size={15} />
          </button>
          <button
            className="tree__toggle"
            title="Borrar"
            onClick={(event) => {
              event.stopPropagation();
              if (window.confirm(`¿Borrar la animación "${animation.name}"?`)) editorStore.deleteAnimation(animation.id);
            }}
          >
            <Icon name="trash" size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
