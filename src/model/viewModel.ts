// Data Binding: View Models, propiedades e instancias (vocabulario de Rive). Muta borradores; sin React.
import { createId } from './factory';
import type {
  AnimDocument,
  Artboard,
  ListenerAction,
  PropertyValue,
  TransitionCondition,
  ViewModel,
  ViewModelChangeAction,
  ViewModelInstance,
  ViewModelProperty,
  ViewModelPropertyType,
} from './types';

const DEFAULT_ENUM_OPTIONS = ['Option 1', 'Option 2'];

export function createProperty(type: ViewModelPropertyType, name: string): ViewModelProperty {
  const id = createId('vmprop');
  return type === 'enum' ? { id, name, type, options: [...DEFAULT_ENUM_OPTIONS] } : { id, name, type };
}

/** Valor con el que nace la propiedad. Trigger no tiene. */
export function initialValue(property: ViewModelProperty): PropertyValue | undefined {
  switch (property.type) {
    case 'boolean':
      return false;
    case 'number':
      return 0;
    case 'string':
      return '';
    case 'enum':
      return property.options[0];
    case 'trigger':
      return undefined;
  }
}

/** Ajusta un valor cualquiera al tipo de la propiedad (un Enum solo admite sus opciones). */
export function coerceValue(property: ViewModelProperty, value: unknown): PropertyValue | undefined {
  switch (property.type) {
    case 'boolean':
      return Boolean(value);
    case 'number': {
      const number = Number(value);
      return Number.isFinite(number) ? number : 0;
    }
    case 'string':
      return String(value);
    case 'enum':
      return property.options.includes(String(value)) ? String(value) : property.options[0];
    case 'trigger':
      return undefined;
  }
}

/** Añade la propiedad y su valor inicial en todas las instancias. */
export function addProperty(viewModel: ViewModel, property: ViewModelProperty): ViewModelProperty {
  viewModel.properties.push(property);
  const value = initialValue(property);
  if (value !== undefined) for (const instance of viewModel.instances) instance.values[property.id] = value;
  return property;
}

export function createInstance(viewModel: ViewModel, name: string): ViewModelInstance {
  const values: Record<string, PropertyValue> = {};
  for (const property of viewModel.properties) {
    const value = initialValue(property);
    if (value !== undefined) values[property.id] = value;
  }
  return { id: createId('vminst'), name, values };
}

export function propertyValue(property: ViewModelProperty, instance: ViewModelInstance): PropertyValue | undefined {
  return instance.values[property.id] ?? initialValue(property);
}

export function findProperty(document: AnimDocument, propertyId: string): { viewModel: ViewModel; property: ViewModelProperty } | null {
  for (const viewModel of document.viewModels) {
    const property = viewModel.properties.find((p) => p.id === propertyId);
    if (property) return { viewModel, property };
  }
  return null;
}

/** View Model asignado al artboard y su instancia activa: los datos que lee la State Machine. */
export function artboardDataContext(document: AnimDocument, artboard: Artboard): { viewModel: ViewModel; instance: ViewModelInstance } | null {
  const viewModel = document.viewModels.find((vm) => vm.id === artboard.viewModelId);
  const instance = viewModel?.instances.find((i) => i.id === artboard.viewModelInstanceId) ?? viewModel?.instances[0];
  return viewModel && instance ? { viewModel, instance } : null;
}

export function defaultPropertyCondition(property: ViewModelProperty): TransitionCondition {
  const id = createId('cond');
  if (property.type === 'trigger') return { id, propertyId: property.id };
  return { id, propertyId: property.id, op: '==', value: property.type === 'boolean' ? true : initialValue(property) };
}

/** View Model Change por defecto: Boolean a true, Trigger fire y los demás a su valor inicial. */
export function defaultPropertyAction(property: ViewModelProperty): ViewModelChangeAction {
  const id = createId('action');
  if (property.type === 'trigger') return { id, propertyId: property.id, type: 'fireProperty' };
  return { id, propertyId: property.id, type: 'setProperty', value: property.type === 'boolean' ? true : initialValue(property)! };
}

/** Pasa cada condición y acción de las máquinas del documento por un filtro (que también puede corregirlas). */
function filterReferences(document: AnimDocument, keepCondition: (c: TransitionCondition) => boolean, keepAction: (a: ListenerAction) => boolean): void {
  for (const artboard of document.artboards) {
    for (const machine of artboard.stateMachines) {
      for (const layer of machine.layers) for (const transition of layer.transitions) transition.conditions = transition.conditions.filter(keepCondition);
      for (const listener of machine.listeners) listener.actions = listener.actions.filter(keepAction);
    }
  }
}

function removePropertyReferences(document: AnimDocument, propertyIds: Set<string>): void {
  filterReferences(
    document,
    (c) => !c.propertyId || !propertyIds.has(c.propertyId),
    (a) => !('propertyId' in a) || !propertyIds.has(a.propertyId),
  );
}

export function removeProperty(document: AnimDocument, propertyId: string): void {
  const found = findProperty(document, propertyId);
  if (!found) return;
  found.viewModel.properties = found.viewModel.properties.filter((p) => p.id !== propertyId);
  for (const instance of found.viewModel.instances) delete instance.values[propertyId];
  removePropertyReferences(document, new Set([propertyId]));
}

export function removeViewModel(document: AnimDocument, viewModelId: string): void {
  const viewModel = document.viewModels.find((vm) => vm.id === viewModelId);
  if (!viewModel) return;
  document.viewModels = document.viewModels.filter((vm) => vm.id !== viewModelId);
  removePropertyReferences(document, new Set(viewModel.properties.map((p) => p.id)));
  for (const artboard of document.artboards) {
    if (artboard.viewModelId !== viewModelId) continue;
    artboard.viewModelId = null;
    artboard.viewModelInstanceId = null;
  }
}

/** false si es la última instancia (un View Model siempre tiene una). Los artboards que la usaban pasan a la primera. */
export function removeInstance(document: AnimDocument, viewModelId: string, instanceId: string): boolean {
  const viewModel = document.viewModels.find((vm) => vm.id === viewModelId);
  if (!viewModel || viewModel.instances.length <= 1 || !viewModel.instances.some((i) => i.id === instanceId)) return false;
  viewModel.instances = viewModel.instances.filter((i) => i.id !== instanceId);
  for (const artboard of document.artboards) if (artboard.viewModelInstanceId === instanceId) artboard.viewModelInstanceId = viewModel.instances[0].id;
  return true;
}

/**
 * Opciones de un Enum (sin vacías ni repetidas). Los valores de instancias,
 * condiciones y acciones que ya no existen pasan a la primera. false si no queda ninguna.
 */
export function setEnumOptions(document: AnimDocument, propertyId: string, options: string[]): boolean {
  const found = findProperty(document, propertyId);
  if (found?.property.type !== 'enum') return false;
  const clean = [...new Set(options.map((o) => o.trim()).filter(Boolean))];
  if (clean.length === 0) return false;
  const property = found.property;
  property.options = clean;
  const fix = (value: unknown) => coerceValue(property, value)!;
  for (const instance of found.viewModel.instances) instance.values[propertyId] = fix(instance.values[propertyId]);
  filterReferences(
    document,
    (condition) => {
      if (condition.propertyId === propertyId) condition.value = fix(condition.value);
      return true;
    },
    (action) => {
      if ('propertyId' in action && action.propertyId === propertyId && action.type === 'setProperty') action.value = fix(action.value);
      return true;
    },
  );
  return true;
}
