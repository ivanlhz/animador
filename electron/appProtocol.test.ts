// @vitest-environment node
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_ORIGIN, CONTENT_SECURITY_POLICY, mimeFor, resolveAppFile } from './appProtocol';

const root = path.resolve('/srv/animador/dist');

describe('resolveAppFile', () => {
  it('la raíz y las rutas sin extensión sirven index.html', () => {
    expect(resolveAppFile(root, 'app://animador/')).toBe(path.join(root, 'index.html'));
    expect(resolveAppFile(root, 'app://animador')).toBe(path.join(root, 'index.html'));
    expect(resolveAppFile(root, 'app://animador/algo/sin-extension')).toBe(path.join(root, 'index.html'));
  });

  it('los archivos del build se resuelven dentro de la raíz, con su ruta y sin la consulta', () => {
    expect(resolveAppFile(root, 'app://animador/assets/index-abc.js?v=1')).toBe(path.join(root, 'assets', 'index-abc.js'));
    expect(resolveAppFile(root, 'app://animador/licenses/OFL-Inter.txt')).toBe(path.join(root, 'licenses', 'OFL-Inter.txt'));
  });

  it('rechaza lo que se sale de la raíz, otros hosts y otros esquemas', () => {
    expect(resolveAppFile(root, 'app://animador/assets/..%2f..%2fpackage.json')).toBeNull();
    expect(resolveAppFile(root, 'app://otro/index.html')).toBeNull();
    expect(resolveAppFile(root, 'file:///etc/passwd')).toBeNull();
    expect(resolveAppFile(root, 'app://animador/a%00.js')).toBeNull();
    expect(resolveAppFile(root, 'no es una url')).toBeNull();
  });

  it('un ../ (también como %2e%2e) lo normaliza la URL y nunca sale de la raíz', () => {
    for (const url of ['app://animador/../secreto.txt', 'app://animador/%2e%2e/%2e%2e/etc/passwd', 'app://animador/assets/../../x.js']) {
      const resolved = resolveAppFile(root, url);
      expect(resolved === null || resolved.startsWith(root), url).toBe(true);
    }
  });
});

describe('contenido', () => {
  it('conoce los tipos que sirve el build', () => {
    expect(mimeFor('a.js')).toContain('text/javascript');
    expect(mimeFor('a.woff')).toBe('font/woff');
    expect(mimeFor('a.wasm')).toBe('application/wasm');
    expect(mimeFor('a.xyz')).toBe('application/octet-stream');
  });

  it('la CSP no deja scripts de otro origen ni eval, y corta la red', () => {
    expect(CONTENT_SECURITY_POLICY).toContain("default-src 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain(`script-src ${APP_ORIGIN};`);
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/unsafe-eval|https?:|\*/);
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/script-src[^;]*unsafe-inline/);
  });
});
