// @vitest-environment node
// El servidor MCP de punta a punta con cliente y servidor unidos en memoria (sin Chrome: el pintado se simula).
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { evaluateProperty } from '../src/engine/evaluate';
import { classDef, findProperty, type RivClassName } from '../src/export/riv/defs';
import { decodeRiv } from '../src/export/riv/file';
import { findNode, walkNodes } from '../src/model/tree';
import type { Artboard, Interpolation, SceneNode } from '../src/model/types';
import { parseProject } from '../src/persistence/projectFile';
import { chromeCandidates } from './browserRenderer';
import { createAnimadorServer, type FrameRenderer, type RenderRequest } from './server';
import { PathGuard } from './session';

const ROBOT = readFileSync('mcp/testing/robot.svg', 'utf8');
const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

let root: string;
let client: Client;
let renders: RenderRequest[];

const fakeRenderer: FrameRenderer = {
  async render(request) {
    renders.push(request);
    return PNG_BYTES;
  },
  async close() {},
};

beforeEach(async () => {
  root = mkdtempSync(path.join(os.tmpdir(), 'animador-mcp-'));
  renders = [];
  const server = createAnimadorServer({ roots: [root], renderer: fakeRenderer });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
});

afterEach(async () => {
  await client.close();
  rmSync(root, { recursive: true, force: true });
});

type Json = Record<string, any>;

/** Llama a una herramienta y devuelve su JSON; con isError devuelve el texto del error. */
async function call(name: string, args: Json = {}): Promise<Json> {
  const result = await client.callTool({ name, arguments: args });
  const text = (result.content as { type: string; text?: string }[]).find((c) => c.type === 'text')?.text ?? '';
  if (result.isError) throw new Error(text);
  return JSON.parse(text);
}

async function robotDoc(): Promise<string> {
  const { doc } = await call('doc_new', { width: 200, height: 200 });
  await call('svg_import', { doc, svg: ROBOT, name: 'robot' });
  return doc;
}

async function savedArtboard(doc: string): Promise<Artboard> {
  const file = path.join(root, `${doc}-copia.animador`);
  await call('doc_save', { doc, path: file });
  return parseProject(readFileSync(file, 'utf8')).artboards[0];
}

const named = (artboard: Artboard, name: string): SceneNode => {
  let found: SceneNode | undefined;
  walkNodes(artboard.children, (node) => {
    if (node.name === name) found = node;
  });
  return found!;
};

describe('herramientas', () => {
  it('expone las 11 herramientas del MVP', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ['animation_create', 'doc_new', 'doc_open', 'doc_save', 'export_lottie', 'export_riv', 'keyframe_set', 'render_frame', 'state_at', 'svg_import', 'tree_get'].sort(),
    );
  });

  it('svg_import: el pivote de cada pieza es el del comentario y la pieza no se mueve', async () => {
    const doc = await robotDoc();
    const { nodes } = await call('tree_get', { doc });
    const byName = Object.fromEntries(nodes.map((n: Json) => [n.name, n]));
    expect(byName.arm.pivot).toEqual([120, 110]);
    expect(byName.head.pivot).toEqual([100, 95]);
    expect(byName.arm.bbox).toEqual([120, 105, 170, 115]);

    const plainDoc = (await call('doc_new', { width: 200, height: 200 })).doc;
    await call('svg_import', { doc: plainDoc, svg: ROBOT.replace(/<!--.*?-->/g, ''), name: 'robot' });
    const plain = Object.fromEntries((await call('tree_get', { doc: plainDoc })).nodes.map((n: Json) => [n.name, n]));
    expect(byName.arm.bbox).toEqual(plain.arm.bbox);
    expect(byName.head.bbox).toEqual(plain.head.bbox);
  });

  it('svg_import lee el <nombre>.pivots.json junto al SVG y lo devuelve en los avisos si sobra', async () => {
    const dir = path.join(root, 'svgs');
    mkdirSync(dir);
    writeFileSync(path.join(dir, 'robot.svg'), ROBOT.replace(/<!--.*?-->/g, ''));
    writeFileSync(path.join(dir, 'robot.pivots.json'), JSON.stringify({ arm: [118, 112], fantasma: [0, 0] }));
    const { doc } = await call('doc_new', { width: 200, height: 200 });
    const result = await call('svg_import', { doc, path: path.join(dir, 'robot.svg') });
    const arm = result.pieces.find((p: Json) => p.name === 'arm');
    expect(arm.pivot).toEqual([118, 112]);
    expect(result.warnings.some((w: string) => w.includes('fantasma'))).toBe(true);
  });

  /** Curva Bézier de CSS resuelta por bisección en x, escrita aquí aparte del motor: el progreso y para un x dado. */
  const bezierProgress = (x1: number, y1: number, x2: number, y2: number, x: number) => {
    const at = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 60; i++) {
      const mid = (low + high) / 2;
      if (at(mid, x1, x2) < x) low = mid;
      else high = mid;
    }
    return at((low + high) / 2, y1, y2);
  };

  // Rotación 0 -> 90 en 30 fotogramas; el esperado a la mitad sale de la fórmula de cada interpolación, no del motor ni del documento guardado.
  it.each(['robot.xml', 'robot'])('svg_import con el archivo %s lee robot.pivots.json (nunca el SVG como sidecar)', async (file) => {
    const dir = path.join(root, 'otros');
    mkdirSync(dir);
    writeFileSync(path.join(dir, file), ROBOT.replace(/<!--.*?-->/g, ''));
    writeFileSync(path.join(dir, 'robot.pivots.json'), JSON.stringify({ arm: [118, 112] }));
    const { doc } = await call('doc_new', { width: 200, height: 200 });
    const result = await call('svg_import', { doc, path: path.join(dir, file) });
    expect(result.pieces.find((p: Json) => p.name === 'arm').pivot).toEqual([118, 112]);
    expect(result.warnings).toEqual([]);
  });

  it('svg_import sin sidecar y con extensión rara no falla ni avisa', async () => {
    writeFileSync(path.join(root, 'solo.txt'), ROBOT.replace(/<!--.*?-->/g, ''));
    const { doc } = await call('doc_new', { width: 200, height: 200 });
    const result = await call('svg_import', { doc, path: path.join(root, 'solo.txt') });
    expect(result.warnings).toEqual([]);
  });

  const CASES: [string, Interpolation, number][] = [
    ['linear', { type: 'linear' }, 45],
    ['hold', { type: 'hold' }, 0],
    ['cubic', { type: 'cubic', x1: 0.9, y1: 0, x2: 1, y2: 0.1 }, 90 * bezierProgress(0.9, 0, 1, 0.1, 0.5)],
    // ElasticEase easeOut con amplitud 1 y periodo 0,5: s = 0,5/(2π)·asin(1) = 0,125 y f(0,5) = 2^-5·sin((0,5-0,125)·4π) + 1 = 0,96875.
    ['elastic', { type: 'elastic', amplitude: 1, period: 0.5, easing: 'easeOut' }, 90 * 0.96875],
  ];

  it.each(CASES)('keyframe_set + state_at (%s): valor esperado al principio, a la mitad y al final', async (_name, interpolation, middle) => {
    const doc = await robotDoc();
    await call('animation_create', { doc, name: 'saludo', fps: 30, duration_frames: 30, loop: 'oneShot' });
    await call('keyframe_set', { doc, animation: 'saludo', node: 'arm', property: 'rotation', frame: 0, value: 0, interpolation });
    await call('keyframe_set', { doc, animation: 'saludo', node: 'arm', property: 'rotation', frame: 30, value: 90 });
    const rotationAt = async (args: Json) => (await call('state_at', { doc, animation: 'saludo', nodes: ['arm'], ...args })).nodes[0].values.rotation;
    expect(await rotationAt({ frame: 0 })).toBe(0);
    expect(await rotationAt({ frame: 15 })).toBeCloseTo(middle, 6);
    expect(await rotationAt({ seconds: 0.5 })).toBeCloseTo(middle, 6);
    expect(await rotationAt({ frame: 30 })).toBe(90);
    // La interpolación guardada es la pedida, y coincide con el motor.
    const artboard = await savedArtboard(doc);
    const arm = named(artboard, 'arm');
    const track = artboard.animations[0].tracks.find((t) => t.nodeId === arm.id && t.property === 'rotation')!;
    expect(track.keyframes[0].interpolation).toEqual(interpolation);
    expect(evaluateProperty(arm, artboard.animations[0], 'rotation', 15)).toBeCloseTo(middle, 6);
  });

  it.each(['banana', 'scalex', 'Rotation', 'vertex:0:0:x', 'paint:nope:color', 'length'])('keyframe_set rechaza la propiedad %s, lista las válidas y el .riv se sigue exportando', async (property) => {
    const doc = await robotDoc();
    await call('animation_create', { doc, name: 'a' });
    await expect(call('keyframe_set', { doc, animation: 'a', node: 'arm', property, frame: 0, value: 1 })).rejects.toThrow(/rotation/);
    const { nodes } = await call('state_at', { doc, animation: 'a', nodes: ['arm'] });
    expect(Object.keys(nodes[0].values).sort()).toEqual(['opacity', 'rotation', 'scaleX', 'scaleY', 'x', 'y']);
    expect((await call('export_riv', { doc, path: path.join(root, 'ok.riv') })).bytes).toBeGreaterThan(0);
  });

  it.each([
    ['opacity', 7],
    ['opacity', -0.1],
    ['scaleX', Number.MAX_VALUE * 2],
    ['rotation', 1e9],
  ])('keyframe_set rechaza %s = %s', async (property, value) => {
    const doc = await robotDoc();
    await call('animation_create', { doc, name: 'a' });
    await expect(call('keyframe_set', { doc, animation: 'a', node: 'arm', property, frame: 0, value })).rejects.toThrow();
  });

  it('keyframe_set acepta las propiedades de pintura que existen y valida el color', async () => {
    const doc = await robotDoc();
    await call('animation_create', { doc, name: 'a' });
    const artboard = await savedArtboard(doc);
    const shape = named(artboard, 'path') as Extract<SceneNode, { type: 'shape' }>;
    const paintId = shape.paints[0].id;
    await call('keyframe_set', { doc, animation: 'a', node: shape.id, property: `paint:${paintId}:color`, frame: 0, value: [1, 0, 0, 1] });
    await expect(call('keyframe_set', { doc, animation: 'a', node: shape.id, property: `paint:${paintId}:color`, frame: 1, value: [2, 0, 0, 1] })).rejects.toThrow(/0 y 1/);
    await expect(call('keyframe_set', { doc, animation: 'a', node: shape.id, property: `paint:${paintId}:color`, frame: 1, value: 3 })).rejects.toThrow();
  });

  it('keyframe_set acepta un nodo por nombre o por id, y una opacidad en la tira', async () => {
    const doc = await robotDoc();
    await call('animation_create', { doc, name: 'a' });
    const { nodes } = await call('tree_get', { doc });
    const head = nodes.find((n: Json) => n.name === 'head');
    await call('keyframe_set', { doc, animation: 'a', node: head.id, property: 'opacity', frame: 0, value: 1 });
    await call('keyframe_set', { doc, animation: 'a', node: 'head', property: 'opacity', frame: 20, value: 0 });
    const state = await call('state_at', { doc, animation: 'a', frame: 20, nodes: ['head'] });
    expect(state.nodes[0].values.opacity).toBe(0);
    await expect(call('keyframe_set', { doc, animation: 'a', node: 'no-existe', property: 'opacity', frame: 0, value: 1 })).rejects.toThrow(/no-existe/);
  });

  it('guardar y abrir da el mismo documento', async () => {
    const doc = await robotDoc();
    await call('animation_create', { doc, name: 'saludo', fps: 24, duration_seconds: 1 });
    await call('keyframe_set', { doc, animation: 'saludo', node: 'arm', property: 'rotation', frame: 12, value: 30 });
    const first = path.join(root, 'robot.animador');
    await call('doc_save', { doc, path: first });
    const reopened = await call('doc_open', { path: first });
    // Sin ruta, doc_save vuelve a escribir el archivo del que se abrió.
    expect((await call('doc_save', { doc: reopened.doc })).path).toBe(first);
    const second = path.join(root, 'otra.animador');
    await call('doc_save', { doc: reopened.doc, path: second });
    expect(parseProject(readFileSync(second, 'utf8'))).toEqual(parseProject(readFileSync(first, 'utf8')));
  });

  it('las rutas fuera de ANIMADOR_MCP_ROOTS se rechazan', async () => {
    const doc = await robotDoc();
    const outside = path.join(os.tmpdir(), 'animador-mcp-fuera.animador');
    await expect(call('doc_save', { doc, path: outside })).rejects.toThrow(/fuera de las carpetas permitidas/);
    await expect(call('doc_open', { path: path.join(root, '..', 'x.animador') })).rejects.toThrow(/fuera de las carpetas permitidas/);
  });

  it('export_riv escribe un .riv que decodeRiv lee, con su animación', async () => {
    const doc = await robotDoc();
    await call('animation_create', { doc, name: 'saludo', fps: 30, duration_frames: 30 });
    await call('keyframe_set', { doc, animation: 'saludo', node: 'arm', property: 'rotation', frame: 0, value: 0 });
    await call('keyframe_set', { doc, animation: 'saludo', node: 'arm', property: 'rotation', frame: 30, value: 90 });
    const file = path.join(root, 'robot.riv');
    const result = await call('export_riv', { doc, path: file });
    expect(Array.isArray(result.warnings)).toBe(true);
    const decoded = decodeRiv(new Uint8Array(readFileSync(file)));
    const count = (name: RivClassName) => decoded.objects.filter((o) => o.typeKey === classDef(name).typeKey).length;
    expect(count('Artboard')).toBe(1);
    expect(count('LinearAnimation')).toBe(1);
    expect(count('KeyFrameDouble')).toBeGreaterThanOrEqual(2);
    const names = decoded.objects.map((o) => o.properties.get(findProperty('Component', 'name').key));
    expect(names).toEqual(expect.arrayContaining(['arm', 'head', 'body']));
  });

  it('export_lottie devuelve los avisos y escribe el JSON', async () => {
    const doc = await robotDoc();
    await call('animation_create', { doc, name: 'saludo', fps: 30, duration_frames: 30 });
    await call('keyframe_set', { doc, animation: 'saludo', node: 'arm', property: 'rotation', frame: 30, value: 90 });
    const file = path.join(root, 'robot.lottie.json');
    const result = await call('export_lottie', { doc, animation: 'saludo', path: file });
    expect(result.warnings).toEqual([]);
    const lottie = JSON.parse(readFileSync(file, 'utf8'));
    expect(lottie.fr).toBe(30);
    expect(lottie.layers.length).toBeGreaterThan(0);
  });

  it('render_frame pinta la pose del instante pedido y devuelve el PNG', async () => {
    const doc = await robotDoc();
    await call('animation_create', { doc, name: 'saludo', fps: 30, duration_frames: 30, loop: 'oneShot' });
    await call('keyframe_set', { doc, animation: 'saludo', node: 'arm', property: 'rotation', frame: 0, value: 0 });
    await call('keyframe_set', { doc, animation: 'saludo', node: 'arm', property: 'rotation', frame: 30, value: 90 });
    const out = path.join(root, 'frame.png');
    const result = await client.callTool({ name: 'render_frame', arguments: { doc, animation: 'saludo', frame: 15, scale: 2, out } });
    const image = (result.content as { type: string; data?: string; mimeType?: string }[]).find((c) => c.type === 'image')!;
    expect(image.mimeType).toBe('image/png');
    expect(Buffer.from(image.data!, 'base64')).toEqual(Buffer.from(PNG_BYTES));
    expect(readFileSync(out)).toEqual(Buffer.from(PNG_BYTES));
    expect(renders).toHaveLength(1);
    expect(renders[0].scale).toBe(2);
    expect((findNode(renders[0].artboard, named(renders[0].artboard, 'arm').id)!.transform.rotation)).toBeCloseTo(45, 6);
  });

  it('sin renderer (sin Chrome) render_frame falla con un mensaje claro y el resto sigue', async () => {
    const server = createAnimadorServer({ roots: [root], renderer: null });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const other = new Client({ name: 'x', version: '0' });
    await Promise.all([server.connect(b), other.connect(a)]);
    const { content } = (await other.callTool({ name: 'doc_new', arguments: {} })) as { content: { text: string }[] };
    const doc = JSON.parse(content[0].text).doc;
    const result = await other.callTool({ name: 'render_frame', arguments: { doc } });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toMatch(/Chrome/);
    await other.close();
  });
});

describe('rutas y entorno', () => {
  it('ANIMADOR_MCP_ROOTS relativo se resuelve contra la carpeta de lanzamiento, no contra donde estén el proceso ni el repo', () => {
    const base = mkdtempSync(path.join(os.tmpdir(), 'animador-base-'));
    try {
      const guard = new PathGuard(['carpeta'], base);
      expect(guard.roots).toEqual([path.join(realpathSync.native(base), 'carpeta')]);
      expect(guard.resolve('a.animador')).toBe(path.join(guard.roots[0], 'a.animador'));
      expect(() => guard.resolve(path.join(base, 'otra', 'a.animador'))).toThrow(/fuera de las carpetas permitidas/);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('una carpeta que empieza por «..» es una carpeta normal, y «..» sí sale', () => {
    const base = mkdtempSync(path.join(os.tmpdir(), 'animador-base-'));
    try {
      const guard = new PathGuard(['..cosas'], base);
      expect(() => guard.resolve('x.animador')).not.toThrow();
      expect(() => guard.resolve('../x.animador')).toThrow(/fuera/);
      expect(() => guard.resolve('..')).toThrow(/fuera/);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('los candidatos de Chrome: CHROME_PATH primero y rutas propias de cada plataforma', () => {
    expect(chromeCandidates('win32', { CHROME_PATH: 'X', ProgramFiles: 'C:/PF' })[0]).toBe('X');
    expect(chromeCandidates('win32', { ProgramFiles: 'C:/PF' })).toContain('C:/PF/Google/Chrome/Application/chrome.exe');
    expect(chromeCandidates('darwin', {})).toContain('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
    expect(chromeCandidates('linux', {})).toContain('/usr/bin/google-chrome');
    expect(chromeCandidates('linux', {})).not.toContain('C:/Program Files/Google/Chrome/Application/chrome.exe');
  });
});

describe('stdio', () => {
  it('pnpm mcp: por stdout solo sale protocolo (cada línea es un mensaje JSON-RPC)', async () => {
    // Lanzado desde otra carpeta y con una raíz relativa: debe colgar de la carpeta de lanzamiento.
    const child = spawn(process.execPath, [path.resolve('mcp/launch.mjs')], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ANIMADOR_MCP_ROOTS: 'sub' } });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString('utf8')));
    const lines: string[] = [];
    let pending = '';
    child.stdout.on('data', (chunk: Buffer) => {
      pending += chunk.toString('utf8');
      const parts = pending.split('\n');
      pending = parts.pop() ?? '';
      lines.push(...parts.filter((l) => l.trim() !== ''));
    });
    const send = (message: object) => child.stdin.write(`${JSON.stringify(message)}\n`);
    const waitFor = async (id: number) => {
      const deadline = Date.now() + 90_000;
      while (Date.now() < deadline) {
        const hit = lines.map((l) => JSON.parse(l)).find((m) => m.id === id);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error(`sin respuesta al mensaje ${id}`);
    };
    try {
      send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } } });
      await waitFor(1);
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const list = await waitFor(2);
      expect(list.result.tools.length).toBe(11);
      send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'doc_new', arguments: {} } });
      await waitFor(3);
      // Todo lo que salió por stdout es JSON-RPC; el resto (Vite, avisos) va a stderr.
      expect(lines.length).toBeGreaterThanOrEqual(3);
      for (const line of lines) expect(JSON.parse(line).jsonrpc).toBe('2.0');
      expect(stderr).toContain(path.join(realpathSync.native(root), 'sub'));
    } finally {
      child.kill();
    }
  }, 120_000);
});
