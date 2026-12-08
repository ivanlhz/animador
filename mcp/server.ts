// Servidor MCP de animador: las herramientas editan el mismo modelo, motor y exportadores que el editor, sin interfaz.
// El pintado de PNG lo hace un FrameRenderer (Chrome sin ventana en producción); el resto corre en Node.
import './environment';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { evaluateProperty, resolveArtboard } from '../src/engine/evaluate';
import { exportLottie, exportWarnings } from '../src/export/lottie';
import { exportRiv } from '../src/export/riv/serialize';
import { importSvg } from '../src/importers/svgImport';
import { createDocument, createId } from '../src/model/factory';
import { upsertKeyframe } from '../src/model/keyframes';
import { findNode } from '../src/model/tree';
import type { AnimatableProperty, AnimDocument, Artboard, Interpolation, KeyframeValue, Rgba } from '../src/model/types';
import { parseProjectWithNotes, PROJECT_EXTENSION, serializeProject } from '../src/persistence/projectFile';
import { validateKeyValue } from './properties';
import { describeNodes, resolveAnimation, resolveFrame, resolveNode } from './nodes';
import { PathGuard, Session } from './session';

export interface RenderRequest {
  document: AnimDocument;
  /** El artboard ya en la pose del instante pedido. */
  artboard: Artboard;
  scale: number;
}

export interface FrameRenderer {
  render(request: RenderRequest): Promise<Uint8Array>;
  close(): Promise<void>;
}

export interface ServerOptions {
  /** Carpetas donde se puede leer y escribir (ANIMADOR_MCP_ROOTS). */
  roots: readonly string[];
  /** Carpeta de la que cuelgan las rutas relativas de roots (por defecto, el directorio de trabajo). */
  baseDir?: string;
  /** null si no hay forma de pintar (sin Chrome): render_frame lo dice y el resto sigue funcionando. */
  renderer: FrameRenderer | null;
}

const MAX_RENDER_PIXELS = 4096 * 4096;

const doc = z.string().describe('Id del documento (doc1, doc2...) que devolvió doc_new o doc_open');
const animationRef = z.string().describe('Id o nombre de la animación');
const nodeRef = z.string().describe('Id o nombre del nodo (si el nombre se repite, usa el id)');
const frame = z.number().min(0).max(100000).optional().describe('Instante en fotogramas');
const seconds = z.number().min(0).max(10000).optional().describe('Instante en segundos (x fps de la animación)');

const interpolationSchema = z
  .object({
    type: z.enum(['linear', 'hold', 'cubic', 'elastic']),
    x1: z.number().optional(),
    y1: z.number().optional(),
    x2: z.number().optional(),
    y2: z.number().optional(),
    amplitude: z.number().optional(),
    period: z.number().optional(),
    easing: z.enum(['easeIn', 'easeOut', 'easeInOut']).optional(),
  })
  .describe('Interpolación del tramo que empieza en esta key. cubic: x1,y1,x2,y2 (por defecto ease in out); elastic: amplitude (1), period (0,5), easing (easeOut)');

function toInterpolation(input: z.infer<typeof interpolationSchema>): Interpolation {
  switch (input.type) {
    case 'linear':
    case 'hold':
      return { type: input.type };
    case 'cubic':
      return { type: 'cubic', x1: input.x1 ?? 0.42, y1: input.y1 ?? 0, x2: input.x2 ?? 0.58, y2: input.y2 ?? 1 };
    case 'elastic':
      return { type: 'elastic', amplitude: input.amplitude ?? 1, period: input.period ?? 0.5, easing: input.easing ?? 'easeOut' };
  }
}

interface ToolOutput {
  data: unknown;
  png?: Uint8Array;
}

/** Todo error (una ruta mala, un nodo que no existe) llega al agente como resultado de herramienta con isError, no como fallo del protocolo. */
async function respond(run: () => ToolOutput | Promise<ToolOutput>) {
  try {
    const { data, png } = await run();
    const content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[] = [];
    if (png) content.push({ type: 'image', data: Buffer.from(png).toString('base64'), mimeType: 'image/png' });
    content.push({ type: 'text', text: JSON.stringify(data) });
    return { content };
  } catch (error) {
    return { isError: true, content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }] };
  }
}

const withExtension = (file: string) => (/\.(animador|json)$/i.test(file) ? file : `${file}${PROJECT_EXTENSION}`);

export function createAnimadorServer(options: ServerOptions): McpServer {
  const session = new Session();
  const guard = new PathGuard(options.roots, options.baseDir);
  const server = new McpServer({ name: 'animador', version: '0.1.0' });
  server.server.onclose = () => void options.renderer?.close();

  const summary = (entry: ReturnType<Session['get']>) => {
    const { artboard } = entry.store;
    return { doc: entry.id, artboard: { id: artboard.id, name: artboard.name, width: artboard.width, height: artboard.height }, animations: artboard.animations.map((a) => a.name) };
  };

  server.registerTool(
    'doc_new',
    { description: 'Crea un documento vacío en la sesión (un artboard sin nada).', inputSchema: z.object({ width: z.number().positive().optional(), height: z.number().positive().optional(), name: z.string().optional(), transparent: z.boolean().optional().describe('Fondo transparente (por defecto, blanco)') }) },
    ({ width, height, name, transparent }) =>
      respond(() => {
        const document = createDocument();
        const artboard = document.artboards[0];
        if (width) artboard.width = width;
        if (height) artboard.height = height;
        if (name) artboard.name = name;
        if (transparent) artboard.background = [1, 1, 1, 0];
        return { data: summary(session.open(document)) };
      }),
  );

  server.registerTool(
    'doc_open',
    { description: 'Abre un archivo .animador en la sesión.', inputSchema: z.object({ path: z.string() }) },
    ({ path: requested }) =>
      respond(() => {
        const file = guard.resolve(requested);
        const { document, notes } = parseProjectWithNotes(readFileSync(file, 'utf8'));
        return { data: { ...summary(session.open(document, file)), path: file, notes } };
      }),
  );

  server.registerTool(
    'doc_save',
    { description: 'Guarda el documento como .animador (sin path, en el archivo del que se abrió o se guardó).', inputSchema: z.object({ doc, path: z.string().optional() }) },
    ({ doc: id, path: requested }) =>
      respond(() => {
        const entry = session.get(id);
        const file = requested ? guard.resolve(withExtension(requested)) : entry.path;
        if (!file) throw new Error('El documento no tiene archivo todavía: indica path.');
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, serializeProject(entry.store.document));
        entry.path = file;
        return { data: { path: file } };
      }),
  );

  server.registerTool(
    'svg_import',
    {
      description:
        'Importa un SVG (path o texto en svg) como un grupo en el centro del artboard. Cada <g id> es una pieza; su pivote sale de <!-- pivot: x y --> o de <nombre>.pivots.json junto al SVG, o del parámetro pivots. Devuelve las piezas con id, pivote y caja.',
      inputSchema: z.object({
        doc,
        path: z.string().optional().describe('Archivo .svg'),
        svg: z.string().optional().describe('El SVG como texto, en vez de path'),
        name: z.string().optional().describe('Nombre del grupo importado'),
        pivots: z.record(z.string(), z.tuple([z.number(), z.number()])).optional().describe('{ id: [x, y] }; manda sobre los comentarios'),
      }),
    },
    ({ doc: id, path: requested, svg, name, pivots }) =>
      respond(() => {
        const { store } = session.get(id);
        if ((requested === undefined) === (svg === undefined)) throw new Error('Indica path o svg (uno de los dos).');
        let text = svg ?? '';
        let sidecar: Record<string, unknown> = {};
        let groupName = name ?? 'SVG';
        if (requested !== undefined) {
          const file = guard.resolve(requested);
          text = readFileSync(file, 'utf8');
          groupName = name ?? path.basename(file).replace(/\.svg$/i, '');
          // <nombre>.pivots.json junto al SVG (nombre sin su extensión), por la misma lista de carpetas permitidas.
          const { dir, name: stem } = path.parse(file);
          const sidecarFile = guard.resolve(path.join(dir, `${stem}.pivots.json`));
          if (sidecarFile !== file && existsSync(sidecarFile)) {
            try {
              sidecar = JSON.parse(readFileSync(sidecarFile, 'utf8'));
            } catch (error) {
              throw new Error(`${path.basename(sidecarFile)}: no se puede leer (${error instanceof Error ? error.message : String(error)})`);
            }
          }
        }
        const imported = importSvg(text, groupName, { ...sidecar, ...pivots });
        imported.group.transform.x = store.artboard.width / 2;
        imported.group.transform.y = store.artboard.height / 2;
        store.insertNode(imported.group);
        const pieces = describeNodes(store.artboard, findNode(store.artboard, imported.group.id)!);
        return { data: { root: imported.group.id, svgSize: [imported.width, imported.height], pieces, warnings: imported.warnings } };
      }),
  );

  const poseAt = (artboard: Artboard, animationName: string | undefined, when: { frame?: number; seconds?: number }) => {
    const animation = resolveAnimation(artboard, animationName, false);
    const at = resolveFrame(animation, when, false);
    return { animation, frame: at, pose: resolveArtboard(artboard, animation, at) };
  };

  server.registerTool(
    'tree_get',
    {
      description: 'Árbol de piezas (lista plana con padre y profundidad): id, nombre, pivote, caja en el artboard, posición, escala, giro y opacidad. Con animation y un instante, en esa pose.',
      inputSchema: z.object({ doc, animation: animationRef.optional(), frame, seconds }),
    },
    ({ doc: id, animation, frame: f, seconds: s }) =>
      respond(() => {
        const { artboard } = session.get(id).store;
        const posed = animation === undefined && f === undefined && s === undefined ? { frame: 0, pose: artboard } : poseAt(artboard, animation, { frame: f, seconds: s });
        return { data: { artboard: { id: artboard.id, width: artboard.width, height: artboard.height }, frame: posed.frame, nodes: describeNodes(posed.pose) } };
      }),
  );

  server.registerTool(
    'animation_create',
    {
      description: 'Crea una animación en el artboard (la duración crece sola si luego pones keys más allá).',
      inputSchema: z.object({
        doc,
        name: z.string().min(1),
        fps: z.number().int().min(1).max(120).optional().describe('Por defecto 60'),
        duration_frames: z.number().int().min(1).optional(),
        duration_seconds: z.number().positive().optional().describe('Por defecto 1 s'),
        loop: z.enum(['oneShot', 'loop', 'pingPong']).optional().describe('Por defecto loop'),
      }),
    },
    (args) =>
      respond(() => {
        const { store } = session.get(args.doc);
        if (store.artboard.animations.some((a) => a.name === args.name)) throw new Error(`Ya hay una animación "${args.name}".`);
        if (args.duration_frames !== undefined && args.duration_seconds !== undefined) throw new Error('Indica duration_frames o duration_seconds, no los dos.');
        store.addAnimation();
        const created = store.artboard.animations[store.artboard.animations.length - 1];
        const fps = args.fps ?? created.fps;
        const durationFrames = args.duration_frames ?? Math.max(1, Math.round((args.duration_seconds ?? 1) * fps));
        store.updateAnimation(created.id, { name: args.name, fps, durationFrames, loop: args.loop ?? 'loop', workArea: { enabled: false, start: 0, end: durationFrames } });
        return { data: { animation: { id: created.id, name: args.name, fps, durationFrames, loop: args.loop ?? 'loop' } } };
      }),
  );

  server.registerTool(
    'keyframe_set',
    {
      description:
        'Pone (o cambia) una key. property: x, y, rotation (grados), scaleX, scaleY, opacity (0-1), length (huesos), vertex:<trazado>:<vértice>:<canal> o paint:<pintura>:color (value = [r,g,b,a] de 0 a 1). La interpolación rige el tramo hasta la key siguiente.',
      inputSchema: z.object({
        doc,
        animation: animationRef,
        node: nodeRef,
        property: z.string(),
        frame,
        seconds,
        value: z.union([z.number(), z.array(z.number()).length(4)]),
        interpolation: interpolationSchema.optional(),
      }),
    },
    (args) =>
      respond(() => {
        const { store } = session.get(args.doc);
        const { artboard } = store;
        const animation = resolveAnimation(artboard, args.animation, true)!;
        const node = resolveNode(artboard, args.node);
        const property = args.property as AnimatableProperty;
        validateKeyValue(node, property, args.value);
        if (args.frame === undefined && args.seconds === undefined) throw new Error('Indica frame o seconds.');
        const at = resolveFrame(animation, args, true);
        const interpolation = args.interpolation ? toInterpolation(args.interpolation) : undefined;
        store.updateDocument((draft) => {
          const target = draft.artboards.find((a) => a.id === artboard.id)!.animations.find((a) => a.id === animation.id)!;
          const key = upsertKeyframe(target, node.id, property, { id: createId('key'), frame: at, value: args.value as KeyframeValue, interpolation: interpolation ?? draft.defaultInterpolation });
          if (interpolation) key.interpolation = interpolation;
        });
        const updated = store.artboard.animations.find((a) => a.id === animation.id)!;
        return { data: { node: node.id, property, frame: at, value: args.value, durationFrames: updated.durationFrames } };
      }),
  );

  server.registerTool(
    'state_at',
    {
      description: 'Valores evaluados en un instante: x, y, scaleX, scaleY, rotation y opacity de cada nodo, y las demás propiedades con keys.',
      inputSchema: z.object({ doc, animation: animationRef.optional(), frame, seconds, nodes: z.array(nodeRef).optional().describe('Por defecto, todos') }),
    },
    (args) =>
      respond(() => {
        const { artboard } = session.get(args.doc).store;
        const animation = resolveAnimation(artboard, args.animation, true)!;
        const at = resolveFrame(animation, args, false);
        const wanted = args.nodes ? new Set(args.nodes.map((ref) => resolveNode(artboard, ref).id)) : null;
        const nodes = describeNodes(artboard).flatMap((info) => {
          if (wanted && !wanted.has(info.id)) return [];
          const node = findNode(artboard, info.id)!;
          const properties = new Set<AnimatableProperty>(['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity']);
          for (const track of animation.tracks) if (track.nodeId === node.id) properties.add(track.property);
          const values: Record<string, number | Rgba> = {};
          for (const property of properties) values[property] = evaluateProperty(node, animation, property, at) as number | Rgba;
          return [{ id: node.id, name: node.name, values }];
        });
        return { data: { animation: animation.name, frame: at, nodes } };
      }),
  );

  server.registerTool(
    'render_frame',
    {
      description: 'Pinta un instante a PNG con el mismo renderizador del editor (Chrome sin ventana). Devuelve la imagen; con out la guarda además en esa ruta.',
      inputSchema: z.object({ doc, animation: animationRef.optional(), frame, seconds, scale: z.number().min(0.1).max(8).optional().describe('Por defecto 1'), out: z.string().optional() }),
    },
    (args) =>
      respond(async () => {
        if (!options.renderer) throw new Error('No se puede pintar: no hay Chrome. Instálalo o define CHROME_PATH con su ejecutable.');
        const { store } = session.get(args.doc);
        const scale = args.scale ?? 1;
        const { artboard } = store;
        if (artboard.width * scale * artboard.height * scale > MAX_RENDER_PIXELS) throw new Error('La imagen sería demasiado grande: baja scale.');
        const posed = poseAt(artboard, args.animation, args);
        const png = await options.renderer.render({ document: store.document, artboard: posed.pose, scale });
        let saved: string | undefined;
        if (args.out) {
          saved = guard.resolve(args.out);
          mkdirSync(path.dirname(saved), { recursive: true });
          writeFileSync(saved, png);
        }
        return { png, data: { frame: posed.frame, size: [Math.ceil(artboard.width * scale), Math.ceil(artboard.height * scale)], path: saved } };
      }),
  );

  server.registerTool(
    'export_lottie',
    {
      description: 'Exporta una animación a Lottie (JSON). Con path lo escribe y devuelve los avisos; sin path devuelve el JSON dentro del resultado.',
      inputSchema: z.object({ doc, animation: animationRef.optional().describe('Sin ella, la única animación (o un Lottie estático si no hay ninguna)'), path: z.string().optional() }),
    },
    (args) =>
      respond(async () => {
        const { store } = session.get(args.doc);
        const { artboard, document } = store;
        const animation = resolveAnimation(artboard, args.animation, false);
        await store.ensureDocumentFonts();
        const lottie = exportLottie(artboard, animation, { images: document.images });
        const warnings = exportWarnings(animation, artboard);
        if (!args.path) return { data: { warnings, lottie } };
        const file = guard.resolve(args.path);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, JSON.stringify(lottie));
        return { data: { path: file, warnings } };
      }),
  );

  server.registerTool(
    'export_riv',
    {
      description: 'Exporta el documento entero (todas sus animaciones) a un archivo .riv de Rive. Devuelve los avisos.',
      inputSchema: z.object({ doc, path: z.string() }),
    },
    (args) =>
      respond(async () => {
        const { store } = session.get(args.doc);
        await store.ensureDocumentFonts();
        const { bytes, warnings, notes } = exportRiv(store.document);
        const file = guard.resolve(args.path);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, bytes);
        return { data: { path: file, bytes: bytes.length, warnings, notes } };
      }),
  );

  return server;
}
