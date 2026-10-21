// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { updateMode } from './updater';

const mode = (platform: NodeJS.Platform, env: Record<string, string> = {}, packaged = true) => updateMode({ packaged, platform, env });

describe('updateMode', () => {
  it('en desarrollo y en los tests no sale a la red', () => {
    expect(mode('win32', {}, false)).toBe('off');
    expect(mode('linux', { APPIMAGE: '/x.AppImage', ANIMADOR_NO_UPDATE: '1' })).toBe('off');
  });

  it('se actualiza solo con el instalador de Windows y con AppImage', () => {
    expect(mode('win32')).toBe('auto');
    expect(mode('linux', { APPIMAGE: '/opt/animador.AppImage' })).toBe('auto');
  });

  it('en macOS sin firma, el portable de Windows y deb/rpm solo avisa', () => {
    expect(mode('darwin')).toBe('notify');
    expect(mode('win32', { PORTABLE_EXECUTABLE_FILE: 'C:\\animador.exe' })).toBe('notify');
    expect(mode('linux')).toBe('notify');
  });
});
