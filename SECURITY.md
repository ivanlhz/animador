# Política de seguridad

## Versiones con soporte

Solo la última versión publicada recibe correcciones de seguridad.

## Cómo avisar de una vulnerabilidad

No abras un issue público. Usa el aviso privado de GitHub: pestaña **Security > Report a vulnerability** del repositorio. Incluye los pasos para reproducirlo, la versión de animador y el sistema operativo.

Se responde en unos días y se publica la corrección antes de dar detalles.

## Qué se considera vulnerabilidad

- Abrir un `.animador` o `.anim.json`, un SVG o una imagen hecho a propósito que ejecute código o lea ficheros fuera de lo que el usuario eligió.
- Saltarse el aislamiento de la app de escritorio (`contextIsolation`, `sandbox`, la CSP o el canal IPC del preload).
- Un instalador o una actualización que no corresponda a la release publicada.
