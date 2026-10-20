import { afterEach, describe, expect, it } from 'vitest';
import { toSfnt } from '../export/riv/font';
import { exportRiv } from '../export/riv/serialize';
import { createArtboard, createText } from '../model/factory';
import type { AnimDocument, FontAsset } from '../model/types';
import { EditorStore } from '../store/editorStore';
import { BUNDLED_FONTS, bundledFontBytes, bytesToBase64, syncDocumentFonts } from './fonts';
import { fontLicense, isOpenFontLicense, licenseWarnings, nonOflWarning } from './license';
import { relicensed, syntheticFont } from './testing/syntheticFont';

afterEach(() => syncDocumentFonts(undefined));

const asBuffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
const inter = () => toSfnt(bundledFontBytes('inter-latin-400-normal.woff'));

describe('detección de la licencia OFL', () => {
  it('reconoce el nombre, la sigla y las dos URL de la licencia', () => {
    expect(isOpenFontLicense('This Font Software is licensed under the SIL Open Font License, Version 1.1.')).toBe(true);
    expect(isOpenFontLicense('Licensed under the OFL')).toBe(true);
    expect(isOpenFontLicense('This font is not licensed under the OFL')).toBe(false);
    expect(isOpenFontLicense('', 'https://scripts.sil.org/OFL')).toBe(true);
    expect(isOpenFontLicense('', 'http://openfontlicense.org')).toBe(true);
    expect(isOpenFontLicense('Copyright (c) Foundry. All rights reserved. Desktop use only.')).toBe(false);
    expect(isOpenFontLicense('Apache License 2.0', 'https://www.apache.org/licenses/LICENSE-2.0')).toBe(false);
    // "OFL" dentro de otra palabra no cuenta.
    expect(isOpenFontLicense('ProfLight Font')).toBe(false);
  });

  it.each(BUNDLED_FONTS.map((f) => f.file))('las fuentes OFL del repositorio (%s) se detectan por su tabla name', (file) => {
    const license = fontLicense(bundledFontBytes(file));
    expect(license.ofl).toBe(true);
    expect(license.url).toMatch(/openfontlicense\.org|scripts\.sil\.org\/OFL/);
  });

  it('también como .ttf convertido, que es lo que embebe el .riv', () => {
    expect(fontLicense(asBuffer(inter())).ofl).toBe(true);
  });

  it('una tabla name sintética no OFL no lo es, y la OFL puede venir en la descripción o en la URL', () => {
    expect(fontLicense(asBuffer(syntheticFont({ license: 'Commercial license. Embedding not permitted.', licenseUrl: 'https://foundry.example/eula' }))).ofl).toBe(false);
    expect(fontLicense(asBuffer(syntheticFont())).ofl).toBe(false);
    expect(fontLicense(asBuffer(syntheticFont({ license: 'Licensed under the SIL Open Font License 1.1' }))).ofl).toBe(true);
    expect(fontLicense(asBuffer(syntheticFont({ licenseUrl: 'https://scripts.sil.org/OFL' }))).ofl).toBe(true);
  });

  it('un archivo que no es una fuente no declara licencia y no revienta', () => {
    expect(fontLicense(new ArrayBuffer(4)).ofl).toBe(false);
  });
});

/** Documento con un texto que usa una fuente embebida (la de Inter con la tabla name cambiada). */
function documentUsingEmbedded(license: string | undefined, licenseUrl?: string): AnimDocument {
  const bytes = relicensed(inter(), 'Mi fuente', license, licenseUrl);
  const font: FontAsset = { id: 'f1', name: 'x.ttf', family: 'Mi fuente', weight: 400, format: 'ttf', data: bytesToBase64(asBuffer(bytes)) };
  const artboard = createArtboard('A', 100, 100);
  const text = createText('Hola');
  if (text.geometry.kind === 'text') text.geometry.fontFamily = 'Mi fuente';
  artboard.children.push(text);
  const document: AnimDocument = { version: 1, fonts: [font], viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
  syncDocumentFonts(document.fonts);
  return document;
}

describe('avisos de licencia al exportar', () => {
  it('una fuente embebida sin OFL que usa un texto avisa en Lottie y en el .riv, sin bloquear la exportación', () => {
    const document = documentUsingEmbedded('Commercial license. Desktop use only.');
    const expected = [nonOflWarning('Mi fuente 400', 'el Lottie')];
    expect(licenseWarnings(document, document.artboards, 'el Lottie')).toEqual(expected);
    const riv = exportRiv(document);
    expect(riv.warnings).toEqual([nonOflWarning('Mi fuente 400', 'el .riv')]);
    expect(riv.bytes.length).toBeGreaterThan(0);
    expect(expected[0]).toContain('puede que su licencia no permita distribuirla');
  });

  it('una fuente embebida OFL no avisa, ni una sin uso', () => {
    const ofl = documentUsingEmbedded(undefined, 'https://scripts.sil.org/OFL');
    expect(licenseWarnings(ofl, ofl.artboards, 'el Lottie')).toEqual([]);
    expect(exportRiv(ofl).warnings).toEqual([]);
    const unused = documentUsingEmbedded('Commercial');
    if (unused.artboards[0].children[0].type === 'shape' && unused.artboards[0].children[0].geometry.kind === 'text') unused.artboards[0].children[0].geometry.fontFamily = 'Inter';
    expect(licenseWarnings(unused, unused.artboards, 'el Lottie')).toEqual([]);
  });
});

describe('cargar una fuente a mano', () => {
  it('una sin OFL se embebe con un aviso (tono error); una OFL, sin aviso', () => {
    const store = new EditorStore();
    expect(store.addFontAsset('mi.ttf', asBuffer(relicensed(inter(), 'Mi fuente', 'Commercial')))).not.toBeNull();
    expect(store.document.fonts).toHaveLength(1);
    expect(store.getState().notice?.tone).toBe('error');
    expect(store.getState().notice?.text).toContain('no declara la licencia SIL OFL');
    store.addFontAsset('inter.ttf', asBuffer(relicensed(inter(), 'Otra', undefined, 'https://openfontlicense.org')));
    expect(store.document.fonts).toHaveLength(2);
    expect(store.getState().notice?.tone).toBe('info');
  });
});
