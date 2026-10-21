declare const __APP_VERSION__: string;

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
export const APP_LICENSE = 'MIT';
export const APP_COPYRIGHT = 'Copyright (c) 2026 Iván López Hdez';

/** Aviso de marca: animador no es de Rive ni está respaldado por Rive. */
export const RIVE_DISCLAIMER =
  'animador es un proyecto independiente, no afiliado ni respaldado por Rive, Inc. Rive es una marca de sus respectivos titulares. animador exporta al formato .riv usando el runtime abierto de Rive.';

/** Aviso de marca en inglés: el texto exacto que lleva README.md. */
export const RIVE_DISCLAIMER_EN =
  "animador is an independent project, not affiliated with or endorsed by Rive, Inc. Rive is a trademark of its respective owners. animador exports to the .riv format using Rive's open-source runtime.";

/** Repositorio público (placeholder hasta crearlo): de aquí salen el enlace a las releases del aviso de versión nueva. Cámbialo junto a `homepage` de package.json y a `publish` de electron-builder.yml. */
export const APP_REPOSITORY_URL = 'https://github.com/usuario-github/animador';
