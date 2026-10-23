// Genera src/export/riv/defs.generated.ts leyendo los _base.hpp de rive-runtime.
// dev/defs/*.json ya no está en el repo público (la doc del formato enlaza un
// commit antiguo de rive-cpp), así que la fuente son las cabeceras que se
// generaban a partir de esas definiciones.
//
//   node scripts/gen-riv-defs.mjs <ruta a rive-runtime> [commit]
//
// Solo se emiten las clases que usa el exportador y sus antepasados.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const USED = [
  'Backboard', 'Artboard', 'Shape', 'Rectangle', 'Ellipse', 'Polygon', 'Star', 'PointsPath', 'StraightVertex', 'CubicDetachedVertex',
  'Fill', 'Stroke', 'SolidColor', 'LinearGradient', 'RadialGradient', 'GradientStop', 'TrimPath',
  'LinearAnimation', 'KeyedObject', 'KeyedProperty', 'KeyFrameDouble', 'KeyFrameColor', 'CubicEaseInterpolator', 'ElasticInterpolator',
  'StateMachine', 'StateMachineBool', 'StateMachineNumber', 'StateMachineTrigger', 'StateMachineLayer',
  'EntryState', 'AnyState', 'ExitState', 'AnimationState', 'StateTransition',
  'TransitionBoolCondition', 'TransitionNumberCondition', 'TransitionTriggerCondition',
  'StateMachineListenerSingle', 'ListenerBoolChange', 'ListenerNumberChange', 'ListenerTriggerChange',
  'DataEnumCustom', 'DataEnumValue', 'ViewModel', 'ViewModelPropertyBoolean', 'ViewModelPropertyNumber', 'ViewModelPropertyString', 'ViewModelPropertyTrigger', 'ViewModelPropertyEnumCustom',
  'ViewModelInstance', 'ViewModelInstanceBoolean', 'ViewModelInstanceNumber', 'ViewModelInstanceString', 'ViewModelInstanceTrigger', 'ViewModelInstanceEnum',
  'BindablePropertyBoolean', 'BindablePropertyNumber', 'BindablePropertyString', 'BindablePropertyEnum', 'BindablePropertyTrigger', 'DataBindContext',
  'TransitionViewModelCondition', 'TransitionPropertyViewModelComparator', 'TransitionSelfComparator', 'TransitionValueBooleanComparator', 'TransitionValueNumberComparator', 'TransitionValueStringComparator', 'TransitionValueEnumComparator', 'ListenerViewModelChange', 'DataConverterBooleanNegate',
  'Text', 'TextStylePaint', 'TextValueRun', 'FontAsset', 'FileAssetContents',
  'Image', 'ImageAsset',
  'ListenerAlignTarget', 'DistanceConstraint',
  'Bone', 'RootBone', 'Skin', 'Tendon', 'Weight', 'CubicWeight',
  'ClippingShape',
  // DashPath y Dash se añadieron a mano a defs.generated.ts (F85, spike): regenerar con rive-runtime reproduce las mismas líneas.
  'DashPath', 'Dash',
];

// Cómo se lee cada Core*Type del fichero (src/core/field_types/*.cpp).
const FIELD = {
  CoreUintType: 'uint', CoreIdType: 'uint', CoreBoolType: 'bool', CoreDoubleType: 'float',
  CoreStringType: 'string', CoreColorType: 'color', CoreBytesType: 'bytes', CoreIntType: 'int',
};

const [root, commit = 'desconocido'] = process.argv.slice(2);
if (!root) {
  console.error('Uso: node scripts/gen-riv-defs.mjs <ruta a rive-runtime> [commit]');
  process.exit(2);
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (name.endsWith('_base.hpp')) yield path;
  }
}

const classes = new Map();
for (const file of walk(join(root, 'include/rive/generated'))) {
  const source = readFileSync(file, 'utf8');
  const head = /class (\w+)Base\s*:\s*public (\w+)/.exec(source);
  const typeKey = /static const uint16_t typeKey = (\d+);/.exec(source);
  if (!head || !typeKey) continue;
  const keys = new Map();
  for (const m of source.matchAll(/static const uint16_t (\w+)PropertyKey = (\d+);/g)) keys.set(m[1], Number(m[2]));
  const properties = {};
  for (const m of source.matchAll(/case (\w+)PropertyKey:[^;]*?(Core\w+Type)::/g)) {
    const field = FIELD[m[2]];
    if (!field) throw new Error(`${file}: tipo desconocido ${m[2]}`);
    properties[m[1]] = { key: keys.get(m[1]), field };
  }
  // Las propiedades sin caso en deserialize (callbacks) no viajan en el fichero.
  const untyped = [...keys].filter(([name]) => !properties[name]).map(([name, key]) => `${name} (${key})`);
  classes.set(head[1], { typeKey: Number(typeKey[1]), parent: head[2], properties, untyped });
}

const needed = new Set();
for (const name of USED) {
  if (!classes.has(name)) throw new Error(`Clase ${name} no encontrada`);
  for (let n = name; classes.has(n); n = classes.get(n).parent) needed.add(n);
}

const lines = [
  '// GENERADO por scripts/gen-riv-defs.mjs: no editar a mano.',
  `// Fuente: rive-runtime ${commit}, include/rive/generated/**/*_base.hpp.`,
  "import type { RivClassDef } from './defs';",
  '',
  'export const RIV_CLASSES = {',
];
for (const name of [...needed].sort()) {
  const def = classes.get(name);
  const parent = needed.has(def.parent) ? `'${def.parent}'` : 'null';
  const props = Object.entries(def.properties)
    .map(([p, v]) => `${p}: { key: ${v.key}, field: '${v.field}' }`)
    .join(', ');
  if (def.untyped.length) lines.push(`  // No se serializan (calculadas o callbacks): ${def.untyped.join(', ')}`);
  lines.push(`  ${name}: { typeKey: ${def.typeKey}, parent: ${parent}, properties: { ${props} } },`);
}
lines.push('} as const satisfies Record<string, RivClassDef>;', '');

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'export', 'riv', 'defs.generated.ts');
writeFileSync(out, lines.join('\n'));
console.log(`${needed.size} clases -> ${out}`);
