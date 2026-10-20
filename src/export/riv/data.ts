// Data Binding -> .riv: View Models, enums e instancias a nivel de archivo, y los objetos
// que enlazan una condición o un View Model Change con una propiedad.
//
// Orden de los objetos en el archivo (el importador de rive-runtime resuelve por la pila):
// - Archivo: DataEnumCustom con sus DataEnumValue, luego cada ViewModel con sus propiedades,
//   luego las instancias (ViewModelInstance.viewModelId es el índice del View Model) con un valor
//   por propiedad (viewModelPropertyId es el índice de la propiedad). La primera instancia de un
//   View Model es la que el runtime llama por defecto (ViewModel::defaultInstance).
// - Una condición: TransitionViewModelCondition, BindablePropertyX, DataBindContext (hacia el
//   objetivo), TransitionPropertyViewModelComparator y el comparador de la derecha.
// - Un View Model Change: BindablePropertyX con el valor, DataBindContext (hacia el origen) y
//   ListenerViewModelChange. El DataBind apunta al último objeto que no es DataBind.
// La ruta del origen (sourcePathIds) son varuints: [índice del View Model, índice de la propiedad].
import type { AnimDocument, Artboard, PropertyValue, TransitionCondition, ViewModel, ViewModelChangeAction, ViewModelInstance, ViewModelProperty } from '../../model/types';
import { initialValue } from '../../model/viewModel';
import { RivWriter } from './binary';
import { findProperty } from './defs';
import { rivObject, type RivObject } from './file';

/** rive::TransitionConditionOp. */
const CONDITION_OP = { '==': 0, '!=': 1, '<=': 2, '>=': 3, '<': 4, '>': 5 } as const;

/** rive::DataBindFlags: ToTarget 0, ToSource 1. */
const TO_TARGET = 0;
const TO_SOURCE = 1;

/** Posición del DataConverterBooleanNegate entre los conversores del archivo (es el único). */
const NEGATE_CONVERTER = 0;

export interface PropertyRef {
  viewModelIndex: number;
  propertyIndex: number;
  property: ViewModelProperty;
}

export interface DataExport {
  /** Objetos de archivo, que van entre el Backboard y los artboards. */
  objects: RivObject[];
  viewModelIndex: Map<string, number>;
}

/** Instancias de un View Model con la que usa el primer artboard que lo asigna en primer lugar: es la "por defecto" del runtime. */
export function orderedInstances(document: AnimDocument, viewModel: ViewModel): ViewModelInstance[] {
  const active = document.artboards.find((artboard) => artboard.viewModelId === viewModel.id)?.viewModelInstanceId;
  const first = viewModel.instances.find((instance) => instance.id === active) ?? viewModel.instances[0];
  return first ? [first, ...viewModel.instances.filter((instance) => instance !== first)] : [];
}

function instanceValue(property: ViewModelProperty, propertyIndex: number, instance: ViewModelInstance): RivObject {
  const viewModelPropertyId = propertyIndex;
  const value: PropertyValue | undefined = instance.values[property.id] ?? initialValue(property);
  switch (property.type) {
    case 'boolean':
      return rivObject('ViewModelInstanceBoolean', { viewModelPropertyId, propertyValue: Boolean(value) });
    case 'number':
      return rivObject('ViewModelInstanceNumber', { viewModelPropertyId, propertyValue: Number(value) });
    case 'string':
      return rivObject('ViewModelInstanceString', { viewModelPropertyId, propertyValue: String(value) });
    case 'enum':
      return rivObject('ViewModelInstanceEnum', { viewModelPropertyId, propertyValue: Math.max(0, property.options.indexOf(String(value))) });
    case 'trigger':
      // En el runtime un Trigger es un contador uint que sube con cada disparo.
      return rivObject('ViewModelInstanceTrigger', { viewModelPropertyId, propertyValue: 0 });
  }
}

function usesToggle(document: AnimDocument): boolean {
  return document.artboards.some((artboard) => artboard.stateMachines.some((machine) => machine.listeners.some((listener) => listener.actions.some((action) => action.type === 'toggleProperty'))));
}

export function exportViewModels(document: AnimDocument): DataExport {
  const objects: RivObject[] = [];
  if (usesToggle(document)) objects.push(rivObject('DataConverterBooleanNegate', { name: 'Negate' }));
  const viewModelIndex = new Map(document.viewModels.map((viewModel, i) => [viewModel.id, i]));
  // Un enum de Rive es un objeto aparte que la propiedad referencia por su posición en el archivo.
  const enumIndex = new Map<string, number>();
  for (const viewModel of document.viewModels) {
    for (const property of viewModel.properties) {
      if (property.type !== 'enum') continue;
      enumIndex.set(property.id, enumIndex.size);
      objects.push(rivObject('DataEnumCustom', { name: `${viewModel.name} ${property.name}` }));
      for (const option of property.options) objects.push(rivObject('DataEnumValue', { key: option, value: option }));
    }
  }
  for (const viewModel of document.viewModels) {
    objects.push(rivObject('ViewModel', { name: viewModel.name }));
    for (const property of viewModel.properties) {
      switch (property.type) {
        case 'boolean':
          objects.push(rivObject('ViewModelPropertyBoolean', { name: property.name }));
          break;
        case 'number':
          objects.push(rivObject('ViewModelPropertyNumber', { name: property.name }));
          break;
        case 'string':
          objects.push(rivObject('ViewModelPropertyString', { name: property.name }));
          break;
        case 'trigger':
          objects.push(rivObject('ViewModelPropertyTrigger', { name: property.name }));
          break;
        case 'enum':
          objects.push(rivObject('ViewModelPropertyEnumCustom', { name: property.name, enumId: enumIndex.get(property.id)! }));
          break;
      }
    }
  }
  for (const viewModel of document.viewModels) {
    for (const instance of orderedInstances(document, viewModel)) {
      objects.push(rivObject('ViewModelInstance', { name: instance.name, viewModelId: viewModelIndex.get(viewModel.id)! }));
      viewModel.properties.forEach((property, i) => objects.push(instanceValue(property, i, instance)));
    }
  }
  return { objects, viewModelIndex };
}

/** La propiedad, si es del View Model que el artboard tiene asignado (una ajena no se puede enlazar). */
export function resolveProperty(document: AnimDocument, artboard: Artboard, propertyId: string): PropertyRef | null {
  const viewModelIndex = document.viewModels.findIndex((viewModel) => viewModel.id === artboard.viewModelId);
  if (viewModelIndex < 0) return null;
  const properties = document.viewModels[viewModelIndex].properties;
  const propertyIndex = properties.findIndex((property) => property.id === propertyId);
  return propertyIndex < 0 ? null : { viewModelIndex, propertyIndex, property: properties[propertyIndex] };
}

/** El objeto BindableProperty del tipo de la propiedad, con el valor que debe llevar, y la clave de su propertyValue. */
function bindable(property: ViewModelProperty, given: PropertyValue | undefined): { object: RivObject; propertyKey: number } {
  const value = given ?? initialValue(property);
  switch (property.type) {
    case 'boolean':
      return { object: rivObject('BindablePropertyBoolean', { propertyValue: Boolean(value) }), propertyKey: findProperty('BindablePropertyBoolean', 'propertyValue').key };
    case 'number':
      return { object: rivObject('BindablePropertyNumber', { propertyValue: Number(value) }), propertyKey: findProperty('BindablePropertyNumber', 'propertyValue').key };
    case 'string':
      return { object: rivObject('BindablePropertyString', { propertyValue: String(value ?? '') }), propertyKey: findProperty('BindablePropertyString', 'propertyValue').key };
    case 'enum':
      return { object: rivObject('BindablePropertyEnum', { propertyValue: Math.max(0, property.options.indexOf(String(value))) }), propertyKey: findProperty('BindablePropertyEnum', 'propertyValue').key };
    case 'trigger':
      return { object: rivObject('BindablePropertyTrigger'), propertyKey: findProperty('BindablePropertyTrigger', 'propertyValue').key };
  }
}

function dataBind(ref: PropertyRef, propertyKey: number, flags: number, converterId?: number): RivObject {
  const path = new RivWriter();
  path.varuint(ref.viewModelIndex);
  path.varuint(ref.propertyIndex);
  return rivObject('DataBindContext', { propertyKey, flags, sourcePathIds: path.toBytes(), converterId });
}

/** Los objetos de una condición sobre una propiedad del View Model. */
export function viewModelConditionObjects(ref: PropertyRef, condition: TransitionCondition): RivObject[] {
  const { property } = ref;
  const { object, propertyKey } = bindable(property, undefined);
  let right: RivObject;
  switch (property.type) {
    case 'boolean':
      right = rivObject('TransitionValueBooleanComparator', { value: Boolean(condition.value) });
      break;
    case 'number':
      right = rivObject('TransitionValueNumberComparator', { value: Number(condition.value ?? 0) });
      break;
    case 'string':
      right = rivObject('TransitionValueStringComparator', { value: String(condition.value ?? '') });
      break;
    case 'enum':
      right = rivObject('TransitionValueEnumComparator', { value: Math.max(0, property.options.indexOf(String(condition.value))) });
      break;
    case 'trigger':
      right = rivObject('TransitionSelfComparator');
      break;
  }
  return [
    rivObject('TransitionViewModelCondition', { opValue: CONDITION_OP[condition.op ?? '=='] }),
    object,
    dataBind(ref, propertyKey, TO_TARGET),
    rivObject('TransitionPropertyViewModelComparator'),
    right,
  ];
}

/** Los objetos de un View Model Change: fijar, alternar o disparar. */
export function viewModelChangeObjects(ref: PropertyRef, action: ViewModelChangeAction): RivObject[] {
  if (action.type === 'toggleProperty') {
    // El BindableProperty copia la propiedad (enlace hacia el objetivo) y la devuelve negada (enlace hacia el origen, con el conversor).
    const { object, propertyKey } = bindable(ref.property, undefined);
    return [object, dataBind(ref, propertyKey, TO_TARGET), dataBind(ref, propertyKey, TO_SOURCE, NEGATE_CONVERTER), rivObject('ListenerViewModelChange')];
  }
  const value = action.type === 'setProperty' ? action.value : undefined;
  const { object, propertyKey } = bindable(ref.property, value);
  return [object, dataBind(ref, propertyKey, TO_SOURCE), rivObject('ListenerViewModelChange')];
}
