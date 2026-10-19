// Todos los textos de la interfaz en un sitio. Los rótulos usan el vocabulario
// de Rive (en inglés) para que los tutoriales sirvan tal cual; la ayuda al pasar
// el ratón va en español. Cambiar un nombre aquí lo cambia en toda la app.

import type { ListenerEvent } from '../model/types';

export interface Label {
  text: string;
  hint: string;
}

const label = (text: string, hint: string): Label => ({ text, hint });

export const LABELS = {
  // Modos y zonas
  design: label('Design', 'Modo Design: dibujar y estructurar. Tab cambia de modo'),
  animate: label('Animate', 'Modo Animate: timeline y keys. Tocar una propiedad crea una key. Tab cambia de modo'),
  hierarchy: label('Hierarchy', 'Árbol de capas del artboard activo (Ctrl+1)'),
  data: label('Data', 'View Models: propiedades e instancias con las que trabajan las condiciones y los listeners (Ctrl+2)'),
  animations: label('Animations', 'Lista de animaciones del artboard (Ctrl+4)'),
  assets: label('Assets', 'SVG importados en esta sesión (Ctrl+3)'),
  inspector: label('Inspector', 'Propiedades de la selección'),
  timeline: label('Timeline', 'Keys de la animación seleccionada'),
  stateMachine: label('State Machine', 'Nueva State Machine: estados, transiciones, inputs y listeners. Al seleccionarla, el Graph sustituye al Timeline'),
  stateMachineGraph: label('State Machine Graph', 'Arrastra una animación de la lista al Graph, usa + o clic derecho para crear un estado. Acerca el cursor al borde de un estado y arrastra el círculo hasta otro para crear una transición'),
  graphEmptyHint: label('Arrastra una animación aquí o usa +', 'El Graph solo tiene Entry, Any State y Exit'),
  addState: label('+', 'Nuevo estado: vacío o con una animación (también con clic derecho en el Graph o arrastrando desde Animations)'),
  transitionHandle: label('Transition', 'Arrastra hasta otro estado para crear una transición'),
  playStateMachine: label('Play SM', 'Ejecutar la State Machine en el Stage: el ratón dispara los listeners (Shift+Space)'),
  stopStateMachine: label('Stop SM', 'Parar la State Machine y volver a editar (Shift+Space)'),
  layers: label('Layers', 'Cada layer reproduce un estado a la vez; la de más a la derecha gana si dos animan la misma propiedad'),
  addLayer: label('+', 'Nueva layer'),
  inputs: label('Inputs (legacy)', 'Inputs de la máquina: Rive los marca como legacy y recomienda Data Binding (pestaña Data). Siguen funcionando para los tutoriales antiguos'),
  listeners: label('Listeners', 'Eventos del puntero sobre una capa que cambian propiedades del View Model (o inputs)'),
  showListeners: label('Listeners', 'Mostrar u ocultar los listeners de esta State Machine'),
  addListener: label('+ Listener', 'Nuevo listener; usa como target la capa seleccionada en Hierarchy o en el Stage'),
  entry: label('Entry', 'Punto de arranque de la layer'),
  anyState: label('Any State', 'Sus transiciones se pueden tomar desde cualquier estado y se evalúan primero'),
  exit: label('Exit', 'Detiene la layer y deja la última pose'),
  conditions: label('Conditions', 'Todas deben cumplirse (AND). Sin condiciones, la transición se toma al llegar (o al exit time)'),
  transitionDuration: label('Duration', 'Mezcla entre el estado origen y el destino, en ms o en % de la animación origen. 0 = cambio inmediato'),
  exitTime: label('Exit Time', 'Espera a que la animación origen llegue a ese punto (en ms o en %). En bucle vale en cada vuelta'),
  allowExit: label('Allow Exit During Transition', 'Permite tomar otra transición antes de que termine la mezcla'),
  transitionInterpolation: label('Interpolation', 'Curva de la mezcla'),
  stateSpeed: label('Speed', 'Velocidad del estado: multiplica la del timeline. Negativa reproduce al revés'),
  listenTo: label('Listen to', 'Evento del puntero sobre el target'),
  target: label('Target', 'Capa cuya forma es la zona de impacto (un grupo cuenta con todas sus formas)'),
  useSelection: label('Use selection', 'Usar como target la capa seleccionada en Hierarchy o en el Stage'),
  actions: label('Actions', 'Qué hace el listener al dispararse: View Model Change cambia una propiedad del View Model; Input Change (deprecated) cambia un input'),
  viewModelChange: label('View Model Change', 'Fija una propiedad del View Model, alterna un Boolean o dispara un Trigger'),
  inputChange: label('Input Change (deprecated)', 'Cambia un input de la máquina. Rive lo marca como deprecated: usa View Model Change'),
  addViewModel: label('View Model', 'Nuevo View Model con su instancia Instance'),
  addViewModelProperty: label('Add View Model Property', 'Nueva propiedad: Boolean, Number, String, Trigger o Enum'),
  viewModel: label('View Model', 'View Model del artboard (Model en Rive): sus propiedades son las que leen las condiciones y cambian los listeners'),
  viewModelInstance: label('Instance', 'Instancia activa: los valores con los que arranca la State Machine'),

  // Herramientas
  select: label('Select', 'Seleccionar y transformar (V)'),
  translate: label('Translate', 'Solo mover (Q)'),
  rotate: label('Rotate', 'Solo rotar alrededor del origen (W)'),
  scale: label('Scale', 'Solo escalar desde el origen (E)'),
  rectangle: label('Rectangle', 'Dibujar un rectángulo (R). Shift mantiene la proporción, Alt dibuja desde el centro'),
  ellipse: label('Ellipse', 'Dibujar una elipse (O). Shift mantiene la proporción, Alt dibuja desde el centro'),
  polygon: label('Polygon', 'Dibujar un polígono'),
  star: label('Star', 'Dibujar una estrella'),
  pen: label('Pen', 'Pluma (P): clic = vértice recto, arrastrar = curva, clic en el primero cierra, Enter termina'),
  artboardTool: label('Artboard', 'Crear un artboard arrastrando en el Stage (A)'),
  groupTool: label('Group', 'Clic en el Stage para crear un grupo vacío (G). Ctrl+G agrupa la selección'),

  // Archivo
  file: label('File', 'Nuevo, abrir, guardar, importar y exportar'),
  newFile: label('New', 'Empezar un archivo nuevo'),
  open: label('Open…', 'Abrir un proyecto .anim.json'),
  save: label('Save', 'Descargar el proyecto como .anim.json (Ctrl+S)'),
  importSvg: label('Import SVG…', 'Importar un SVG sencillo (path, rect, circle, ellipse, g)'),
  exportLottie: label('Export for Runtime (Lottie)', 'Descargar la animación seleccionada como Lottie JSON'),
  exportRiv: label('Export .riv (beta)', 'Descargar el archivo como .riv de Rive. Beta: solo rectángulos con relleno sólido, animaciones de transformación y color de relleno, y State Machines'),
  testLottie: label('Test Lottie', 'Reproducir el Lottie exportado con lottie-web y compararlo con el editor'),
  preview: label('Preview', 'Ver la animación dentro de un marco de móvil'),
  shortcuts: label('Shortcuts', 'Lista de atajos (Shift+/)'),
  undo: label('Undo', 'Deshacer (Ctrl+Z)'),
  redo: label('Redo', 'Rehacer (Ctrl+Shift+Z)'),
  presets: label('Presets', 'Animaciones de un clic para la capa seleccionada'),

  // Inspector
  file_props: label('File', 'Propiedades del archivo'),
  artboard: label('Artboard', 'Lienzo con su tamaño y fondo'),
  transform: label('Transform', 'Posición, rotación, escala y origen'),
  position: label('Position', 'Posición del origen en el padre (X, Y)'),
  rotation: label('Rotation', 'Rotación en grados'),
  scaleProp: label('Scale', 'Escala horizontal y vertical'),
  origin: label('Origin', 'Punto de pivote en coordenadas locales. Cambiarlo no mueve la forma'),
  opacity: label('Opacity', 'Opacidad de la capa (teclas 1 a 0 en pasos del 10 %)'),
  size: label('Size', 'Ancho y alto'),
  corner: label('Corner', 'Radio de las esquinas'),
  points: label('Points', 'Número de puntas o lados'),
  radius: label('Radius', 'Radio exterior'),
  innerRadius: label('Inner Radius', 'Radio interior de la estrella'),
  fill: label('Fill', 'Relleno'),
  stroke: label('Stroke', 'Trazo'),
  thickness: label('Thickness', 'Grosor del trazo'),
  cap: label('Cap', 'Remate de los extremos del trazo'),
  join: label('Join', 'Unión de las esquinas del trazo'),
  trimPath: label('Trim Path', 'Recorta el trazado: anima End de 0 a 100 % para dibujarlo'),
  trimStart: label('Start', 'Inicio del recorte (%)'),
  trimEnd: label('End', 'Fin del recorte (%)'),
  trimOffset: label('Offset', 'Desplaza el tramo visible (%)'),
  trimMode: label('Mode', 'Sequential recorre todos los trazados seguidos; Synced recorta cada uno por separado'),
  solid: label('Solid', 'Color sólido'),
  linearGradient: label('Linear Gradient', 'Degradado lineal'),
  radialGradient: label('Radial Gradient', 'Degradado radial'),
  background: label('Background', 'Color de fondo del artboard'),
  defaultInterpolation: label('Default interpolation', 'Interpolación que reciben las keys nuevas'),
  key: label('Key', 'Gris: sin animar. Contorno azul: animada. Relleno azul: hay key en el playhead. Clic para añadir o quitar la key'),

  // Timeline
  play: label('Play', 'Reproducir o pausar (Space)'),
  toStart: label('Start', 'Ir al inicio (Ctrl+Shift+,)'),
  toEnd: label('End', 'Ir al final (Ctrl+Shift+.)'),
  duration: label('Duration', 'Duración de la animación en frames'),
  current: label('Current', 'Posición del playhead (, y . mueven 1 frame; con Shift, 10)'),
  fps: label('FPS', 'Fotogramas por segundo; las keys se ajustan a frames enteros'),
  loop: label('Loop', 'One-Shot se detiene al final, Loop vuelve a empezar, Ping-Pong va y vuelve'),
  oneShot: label('One-Shot', 'Se reproduce una vez y se detiene'),
  loopMode: label('Loop', 'Vuelve a empezar al terminar'),
  pingPong: label('Ping-Pong', 'Va hasta el final y vuelve'),
  workArea: label('Work Area', 'Limita la reproducción a un tramo'),
  speed: label('Playback Speed', 'Velocidad de reproducción. Negativa reproduce al revés'),
  showOnlySelected: label('Show Only Selected', 'Muestra solo las keys de la selección'),
  addAnimation: label('+ Timeline', 'Nueva animación en este artboard'),
  interpolation: label('Interpolation', 'Curva entre la key seleccionada y la siguiente'),
  linear: label('Linear', 'Velocidad constante (F7)'),
  cubic: label('Cubic', 'Curva bézier con dos manejadores (F8 Ease In Out, Shift+F8 Ease In, Ctrl+Shift+F8 Ease Out)'),
  hold: label('Hold', 'Mantiene el valor hasta la siguiente key (F6)'),
  setAsDefault: label('Set as default', 'Usar esta interpolación para las keys nuevas'),
} satisfies Record<string, Label>;

export type LabelId = keyof typeof LABELS;

/** Nombres de Rive para los eventos de los listeners. */
export const LISTENER_EVENT_LABELS: Record<ListenerEvent, string> = {
  pointerEnter: 'Pointer Enter',
  pointerExit: 'Pointer Exit',
  pointerDown: 'Pointer Down',
  pointerUp: 'Pointer Up',
  click: 'Click',
};

export const PROPERTY_LABELS: Record<string, string> = {
  x: 'X',
  y: 'Y',
  scaleX: 'Scale X',
  scaleY: 'Scale Y',
  rotation: 'Rotation',
  opacity: 'Opacity',
  fillColor: 'Fill Color',
  strokeColor: 'Stroke Color',
  trimStart: 'Trim Start',
  trimEnd: 'Trim End',
  trimOffset: 'Trim Offset',
};
