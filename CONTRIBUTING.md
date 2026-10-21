# Contribuir a animador

Gracias por querer ayudar. Esto es lo mínimo para que una contribución entre sin vueltas.

## Preparar el entorno

Node 22 y pnpm.

```
pnpm install
pnpm dev          # editor web en http://localhost:5280
pnpm vitest run   # tests
pnpm build        # type-check y build de producción
```

La app de escritorio (Electron) se prueba con `pnpm electron:dev` y se empaqueta con `pnpm dist:win`, `pnpm dist:mac` o `pnpm dist:linux` (ver el README).

## Antes de abrir un PR

1. Una idea por PR, con commits pequeños y un mensaje que explique el porqué.
2. Los cambios de comportamiento llevan un test (`pnpm vitest run` tiene que pasar) y, si tocan la interfaz, el check de Chrome que corresponda (`pnpm check:ui`, `pnpm check:imagenes`, `pnpm check:arranque`...).
3. Las capturas de pantalla no se suben al repositorio: los checks las dejan en `evidence/`, que está ignorada.
4. Ficheros con saltos de línea LF.
5. Si cambias una dependencia de producción o una fuente, regenera los avisos con `pnpm notices`.

## Licencia

Al contribuir aceptas que tu aportación se publica bajo la licencia MIT del proyecto (ver `LICENSE`). Las fuentes incluidas van bajo la SIL Open Font License: no añadas ninguna sin su `OFL-*.txt`.

## Conducta

Este proyecto sigue el [Código de conducta](CODE_OF_CONDUCT.md).
