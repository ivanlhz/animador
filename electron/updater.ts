// Actualizaciones. Windows (instalador) y Linux (AppImage): se descargan solas y se instalan al cerrar o reiniciar.
// macOS sin firma no puede autoactualizarse (Squirrel.Mac exige una app firmada) y el portable de Windows y los
// deb/rpm tampoco se reemplazan solos: ahí solo se avisa de que hay versión nueva, con enlace a la release.

export type UpdateMode = 'auto' | 'notify' | 'off';

export interface UpdateEnvironment {
  packaged: boolean;
  platform: NodeJS.Platform;
  env: Readonly<Record<string, string | undefined>>;
}

export function updateMode({ packaged, platform, env }: UpdateEnvironment): UpdateMode {
  // En desarrollo no hay app-update.yml, y los tests (ANIMADOR_NO_UPDATE) no deben salir a la red.
  if (!packaged || env.ANIMADOR_NO_UPDATE) return 'off';
  if (platform === 'darwin') return 'notify';
  if (platform === 'win32') return env.PORTABLE_EXECUTABLE_FILE ? 'notify' : 'auto';
  return env.APPIMAGE ? 'auto' : 'notify';
}
