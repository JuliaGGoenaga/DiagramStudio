---
mode: agent
description: Crear o modificar una figura de Diagram Studio
---
Lee `PROMPT.md` y `AGENTS.md`. Luego:
- Si hay una petición en `diagrams/.selection.json`, aplícala al archivo indicado en `file`, cambiando solo los ids de `selected` si los hay.
- Si te pido una figura nueva, créala como `diagrams/<nombre_corto>.json` siguiendo el esquema y las reglas de diseño.
- Si adjunto una imagen de referencia, reprodúcela con las variantes del tema (dark / light / outline / accent), no con sus colores literales.
Devuelve JSON válido y resume el cambio en una línea.

Petición: ${input:peticion:¿Qué quieres crear o cambiar?}
