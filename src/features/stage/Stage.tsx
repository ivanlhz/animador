import { useEffect } from 'react';
import { findNode } from '../../model/tree';
import { useImageDrop } from '../toolbar/imageImport';
import { useDisplayedArtboard, useEditor } from '../../store/useEditor';
import type { ToolId } from '../../store/editorStore';
import { useStageCanvas } from './useStageCanvas';
import { useStageInteraction } from './useStageInteraction';
import { useTextEditor } from './useTextEditor';

const TOOL_HINTS: Partial<Record<ToolId, string>> = {
  rectangle: 'Arrastra para dibujar un rectángulo. Shift: cuadrado. Alt: desde el centro',
  ellipse: 'Arrastra para dibujar una elipse. Shift: círculo. Alt: desde el centro',
  polygon: 'Arrastra desde el centro para dibujar un polígono',
  star: 'Arrastra desde el centro para dibujar una estrella',
  pen: 'Clic: vértice. Arrastra: curva. Clic en el primero: cerrar. Enter: terminar. Esc: cancelar',
  text: 'Clic: texto de ancho Auto. Arrastra: texto de ancho fijo. Clic en un texto: editarlo',
  artboard: 'Arrastra para crear un artboard nuevo',
  group: 'Clic para crear un grupo vacío',
  bone: 'Clic: origen del primer hueso. Clic: su punta y, después, un hueso hijo por clic. Clic en la punta de un hueso: seguir desde él. Enter o Esc: terminar la cadena',
  rotate: 'Arrastra para girar la selección alrededor de su origen. Shift: pasos de 15°',
  scale: 'Arrastra un manejador para escalar desde el origen. Shift: proporcional',
  translate: 'Arrastra para mover la selección',
};

const CURSORS: Partial<Record<ToolId, string>> = {
  rectangle: 'crosshair',
  ellipse: 'crosshair',
  polygon: 'crosshair',
  star: 'crosshair',
  pen: 'crosshair',
  text: 'text',
  artboard: 'crosshair',
  group: 'copy',
  bone: 'crosshair',
  translate: 'move',
};

const NO_SELECTION: string[] = [];

export function Stage() {
  const artboard = useDisplayedArtboard();
  const viewport = useEditor((s) => s.viewport);
  const selection = useEditor((s) => s.selection);
  const mode = useEditor((s) => s.mode);
  const tool = useEditor((s) => s.tool);
  const smPlaying = useEditor((s) => s.smPlayback !== null);
  const graphOpen = useEditor((s) => s.activeStateMachineId !== null);
  const groupSelected = selection.length === 1 && findNode(artboard, selection[0])?.type === 'group';
  const interaction = useStageInteraction(artboard, viewport);
  const textEdit = useEditor((s) => s.textEdit);
  const originMode = useEditor((s) => s.originMode);
  const artboardSelected = useEditor((s) => s.artboardSelected);
  const textInput = useTextEditor(artboard, viewport);
  const vertexEdit = interaction.vertexEdit;
  const { canvasRef } = useStageCanvas({ artboard, selection: smPlaying ? NO_SELECTION : selection, mode, tool, pen: interaction.pen, draftRect: interaction.draftRect, marquee: vertexEdit.marquee ?? interaction.marquee, vertexEdit: vertexEdit.active && vertexEdit.model ? { model: vertexEdit.model, selected: vertexEdit.selected } : null, pathPreviews: interaction.pathPreviews, translateGizmo: smPlaying ? null : interaction.translateGizmo, boneDraft: interaction.boneDraft, showBones: !smPlaying, artboardHandles: tool === 'select' && !smPlaying && !textEdit && (artboardSelected || interaction.artboardHandle !== null), textEdit });

  const imageDrop = useImageDrop(canvasRef, viewport);

  const { handleWheel } = interaction;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      const rect = canvas.getBoundingClientRect();
      handleWheel(event, [event.clientX - rect.left, event.clientY - rect.top]);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [canvasRef, handleWheel]);

  const hint = smPlaying
    ? 'State Machine en reproducción: el ratón dispara los listeners. Shift+Space para parar'
    : textEdit
      ? 'Editando texto: Enter nueva línea. Esc o clic fuera para terminar'
      : vertexEdit.active
        ? mode === 'animate'
          ? 'Edit Vertices en Animate: arrastra vértices y asas para crear keys en el playhead. Shift+K: key a todos. Esc o Enter: salir'
          : 'Edit Vertices: clic (Shift suma) o rectángulo para elegir, arrastra para mover, Ctrl+clic: recto/curvo, Supr: borrar. Con la pluma (P), clic en un tramo: nuevo vértice. Esc o Enter: salir'
        : (TOOL_HINTS[tool] ??
        (interaction.pathPreviews.length > 0
          ? 'Trazado seleccionado: Enter o doble clic para editar los vértices. Arrastra para moverlo. Ctrl+clic: Deep Select'
          : groupSelected
            ? 'Grupo seleccionado: doble clic sobre una forma para seleccionarla dentro (Ctrl+clic: Deep Select)'
            : graphOpen
          ? 'State Machine: Play SM o Shift+Space para probarla. Aquí los cambios son de diseño, no crean keys'
          : mode === 'animate'
            ? 'Animate: mover, girar o escalar crea keys en el playhead'
            : 'Clic para seleccionar. Arrastra desde un hueco: rectángulo de selección (Shift suma). Arrastra un borde del artboard para cambiar su tamaño (Shift: proporción). Ctrl+clic: Deep Select. Doble clic en un texto: editarlo. Ctrl+rueda: zoom. Botón derecho: desplazar'));

  return (
    <main className="stage" aria-label="Stage" onScroll={textInput.onStageScroll} {...imageDrop}>
      <canvas
        ref={canvasRef}
        data-sm-playing={smPlaying || undefined}
        data-text-editing={textEdit ? true : undefined}
        style={{ cursor: smPlaying ? 'default' : textEdit ? 'text' : interaction.cursor ?? CURSORS[tool] ?? 'default' }}
        {...interaction.handlers}
      />
      {textEdit && <textarea ref={textInput.ref} className="stage__text-input" aria-label="Texto en edición" wrap="off" spellCheck={false} {...textInput.handlers} />}
      {originMode && (
        <div className="stage__badge" role="status" aria-label="Modo origen activo">
          Modo origen (Y): {selection.length === 1 ? 'las flechas mueven el pivote y el dibujo se queda quieto' : 'selecciona un solo objeto para mover su pivote'}. Y para salir
        </div>
      )}
      {vertexEdit.active && (
        <div className="stage__badge stage__badge--vertices" role="status" aria-label="Modo Edit Vertices activo">
          Edit Vertices: {vertexEdit.selected.length === 0 ? 'ningún vértice seleccionado' : `${vertexEdit.selected.length} seleccionado${vertexEdit.selected.length === 1 ? '' : 's'}`}
        </div>
      )}
      <div className="stage__hint">{hint}</div>
      <div className="stage__zoom">{Math.round(viewport.zoom * 100)} %</div>
    </main>
  );
}
