import { describe, expect, it } from 'vitest';
import { automaticResponse, isAutomation } from './automation';

describe('modo automatizado', () => {
  it('solo con ANIMADOR_AUTOMATION=1', () => {
    expect(isAutomation({ ANIMADOR_AUTOMATION: '1' })).toBe(true);
    expect(isAutomation({})).toBe(false);
    expect(isAutomation({ ANIMADOR_AUTOMATION: '0' })).toBe(false);
  });

  it('al cerrar con cambios elige No guardar, para que la ventana se cierre sin quedarse esperando', () => {
    expect(automaticResponse({ buttons: ['Guardar', 'No guardar', 'Cancelar'], cancelId: 2 })).toBe(1);
  });

  it('al descartar elige Descartar los cambios', () => {
    expect(automaticResponse({ buttons: ['Descartar los cambios', 'Cancelar'], cancelId: 1 })).toBe(0);
  });

  it('cualquier otro diálogo responde Cancelar (o el primer botón si no hay cancelId)', () => {
    expect(automaticResponse({ buttons: ['Reiniciar ahora', 'Más tarde'], cancelId: 1 })).toBe(1);
    expect(automaticResponse({ buttons: ['Aceptar'] })).toBe(0);
  });
});
