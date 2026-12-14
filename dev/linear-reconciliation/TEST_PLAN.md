# Test Plan

| Campo | Valor |
| --- | --- |
| Alcance | Aceptación independiente de la reconciliación entre Clowder, `clowder-use-linear` y Linear. |
| Rama | `feat/linear-compatibility`. |
| Modo actual | Pruebas locales con fixtures. No se autoriza escritura remota en esta fase. |
| Riesgo | Alto en integridad de datos, identidad, recuperación y cierre posmerge. |
| Oráculo principal | Fixtures estatales con `callTool` falso, recibos verificables y reread del estado normalizado. |

## Fuentes y límites

Este plan deriva sus casos de [PLAN](PLAN.md), [Technical Design](TECHNICAL_DESIGN.md), el [PRD de compatibilidad](../linear-compatibility/PRD.md), [CONTEXT](../../CONTEXT.md), [TRACKER_RULES](../../TRACKER_RULES.md), [JIRA_RULES](../../JIRA_RULES.md) y la [guía Use Linear](../../skills/use-linear/SKILL.md). [Developer Evidence](../linear-compatibility/DEVELOPER_EVIDENCE.md) se usa como contexto y no como evidencia independiente de aceptación.

Linear es el proveedor de este plan. Jira conserva su contrato y debe pasar las regresiones existentes, pero no se cambia su jerarquía para satisfacer las reglas específicas de Linear. Los tests no leen `.env`, no muestran credenciales y no llaman una cuenta real. La prueba viva queda fuera de la entrada autorizada y requiere una decisión posterior sobre un proyecto descartable.

Cada caso que pueda mutar estado debe pasar por el adaptador y `scripts/tracker-mutate.sh`, con intención, reread, recibo y replay verificable. Un test que invoque el MCP directamente no demuestra el contrato de Clowder. Las respuestas de fixtures deben conservar únicamente los campos necesarios para el oráculo y no deben incluir secretos ni perfiles completos.

## Criterios de aceptación

| ID | Resultado observable | Evidencia mínima |
| --- | --- | --- |
| A1 | La configuración identifica una persona humana mediante UUID público y una política de milestones y profundidad explícitas. | Validación estructural, diagnóstico y casos de migración sin escritura. |
| A2 | Doctor pagina la membresía completa y acepta solo una persona activa y elegible del equipo configurado. | Fixture de varias páginas, usuario ausente, inactivo, invitado o de otro equipo. |
| A3 | Toda creación nueva tiene `assignee`, prioridad `1..4`, alcance correcto y reread verificado. | Request capturado, recibo y snapshot final sin campos ajenos reemplazados. |
| A4 | Las ediciones de metadata requieren snapshot esperado, son idempotentes, deduplican Resources y bloquean conflictos inseguros. | Primera aplicación, replay con el mismo digest, snapshot obsoleto y URL conflictiva. |
| A5 | El grafo nativo admite Features con o sin hijos, Bugs bajo su owning issue, milestones opcionales según política y solo descendientes del alcance. | Casos positivos y negativos de jerarquía con paginación y archivados. |
| A6 | Las tarjetas contienen el formato breve de Use Linear y citan documentos y commits según ownership, preservando contenido ajeno. | Comparación antes y después, títulos y URLs exactos, deduplicación. |
| A7 | La entrega completa bloquea el merge si falta cualquier requisito, evidencia, revisión, CI o tarjeta requerida. | Scope completo, gate negativo y recibo Ready for Merge. |
| A8 | La entrega parcial exige aprobación humana explícita, registra su scope y mantiene abiertos los IDs aplazados. | Aprobación válida, aprobación ausente, aprobación invalidada y reread posmerge. |
| A9 | La reconciliación posmerge cierra solo lo entregado y verificado, primero hojas y luego padres, incluso con varios PR. | `deliveryId`, head integrado, scope acumulado y estado final. |
| A10 | Timeout, drift, respuesta ambigua, replay o rollback no duplican issues ni emiten éxito falso, y las regresiones Jira permanecen verdes. | Journal, recibos `applied`, `recovered` o `replayed`, y suite Jira completa. |

## Fase 1, identidad, prioridad y Resources

Cada caso de esta fase debe ejecutarse con un fixture de proyecto y equipo válidos. El test debe inspeccionar la solicitud MCP, la intención durable, el reread y el recibo. El caso pasa solo si no escribe cuando el diagnóstico o la precondición falla.

| ID | Caso accionable | Oráculo de aceptación | Prioridad |
| --- | --- | --- | --- |
| F1-01 | Cargar `linear.user` como UUID, `milestone-policy` como `optional` o `required` y `hierarchy.max-depth` como entero positivo. | La configuración válida se normaliza sin secretos. Un nombre, UUID inválido, política desconocida, profundidad cero o campo ambiguo produce `needs-migration` y cero llamadas de escritura. | P0 |
| F1-02 | Omitir `linear.user` en una configuración histórica y leer un recibo histórico sin metadata nueva. | La lectura histórica sigue funcionando. Doctor informa la migración requerida. Una creación o edición nueva se bloquea antes del MCP. | P0 |
| F1-03 | Devolver `list_users` en varias páginas, con el UUID configurado en la última página. | Doctor consume todos los cursores, selecciona únicamente el UUID exacto y no depende del usuario autenticado ni del primer resultado. | P0 |
| F1-04 | Repetir el descubrimiento con UUID ausente, membresía inactiva, invitado o equipo diferente. | Cada variante produce un diagnóstico distinto y accionable, sin assignee alternativo ni mutación remota. | P0 |
| F1-05 | Crear una tarjeta con prioridad urgente, alta, normal y baja. | Cada request usa el valor nativo correspondiente `1`, `2`, `3` o `4`, asigna `linear.user`, verifica scope y relee los mismos valores. | P0 |
| F1-06 | Intentar crear con prioridad `0`, ausente o con un valor fuera de `1..4`. | La validación rechaza la solicitud antes de `save_issue`. No se crea tarjeta ni recibo de éxito. | P0 |
| F1-07 | Crear una Subfeature sin assignee o prioridad explícita en la solicitud de negocio. | Se heredan ambos campos del padre inmediato. Una excepción explícita conserva razón, actor y evidencia, y no cambia el Active Owner de Clowder. | P1 |
| F1-08 | Preparar una edición sobre una tarjeta existente con assignee, prioridad y Resources ajenos. | `previewMetadata` muestra solo los cambios solicitados, conserva labels, descripción, padres y Resources no administrados, y contiene digest y snapshot esperado. | P0 |
| F1-09 | Aplicar el plan de F1-08 dos veces con el mismo ID y digest. | La segunda ejecución es `replayed` o no-op verificado. No hay segunda mutación ni duplicado. | P0 |
| F1-10 | Cambiar el snapshot remoto entre preview y apply. | La aplicación se rechaza como stale o conflicto, no sobrescribe el estado nuevo y exige un preview actualizado. | P0 |
| F1-11 | Agregar un Resource con título exacto y URL HTTP absoluta. | La tarjeta contiene el enlace tras reread. El título conserva la primera línea exacta del commit o el nombre real del documento. | P0 |
| F1-12 | Agregar una URL ya presente con el mismo título y luego con otro título. | El primer caso es idempotente. El segundo queda bloqueado por conflicto y no elimina ni reemplaza el enlace existente. | P0 |
| F1-13 | Resolver una URL mediante `get_attachment` cuando la lectura inicial solo devuelve ID. | Se deduplica por URL completa, no por título o ID accidental. Un Resource ajeno permanece intacto. | P1 |
| F1-14 | Registrar un commit local sin URL remota y otro commit publicado. | El primero queda como evidencia pendiente y no como Resource verificado. El segundo usa título de primera línea y URL completa con hash. | P1 |
| F1-15 | Leer y actualizar una tarjeta con `milestone: null` bajo cada política. | `optional` acepta la rama sin milestone. `required` bloquea la nueva escritura sin inventar un milestone. | P1 |

### Casos de seguridad y preservación de Fase 1

- Configurar valores que parezcan credenciales, correos o respuestas completas del proveedor y comprobar que no se escriben en logs, snapshots, recibos ni configuración persistida.
- Incluir labels, descripción, parent, assignee, prioridad y Resources no administrados, luego verificar byte por byte o por comparación estructural que sobreviven a una edición mínima.
- Devolver una respuesta MCP incompleta, JSON inválido, error de autorización o timeout, y comprobar que no se emite un recibo de éxito ni se reintenta con otro mutation ID.
- Verificar que una mutación de metadata no se usa como handoff y que el Active Owner continúa derivándose del Status canónico de Clowder.

## Fase 2, jerarquía, milestones y migración

| ID | Caso accionable | Oráculo de aceptación | Prioridad |
| --- | --- | --- | --- |
| H2-01 | Enumerar una Feature sin hijos y ejecutar discovery, cierre de scope y replay. | La Feature es válida, no se crea una Subfeature artificial y el cierre evalúa su propio resultado y gates. | P0 |
| H2-02 | Crear una Feature con una Subfeature y una Subfeature con Bug. | Cada issue tiene un único parent nativo, el mismo proyecto y equipo, y el Bug queda en el owning issue más específico. | P0 |
| H2-03 | Crear un Bug directamente bajo Feature y otro bajo Subfeature. | Ambos son válidos para Linear cuando el padre posee el defecto. Jira continúa rechazando el Bug directo bajo Feature según `JIRA_RULES.md`. | P0 |
| H2-04 | Intentar parent duplicado, ciclo, parent ausente, equipo ajeno, proyecto ajeno o profundidad mayor que `max-depth`. | Discovery, create, reparent y close rechazan antes de escribir, con el ID y la relación que causan el bloqueo. | P0 |
| H2-05 | Releer una rama donde solo algunos issues tienen milestone y otra completamente sin milestone. | La política configurada decide el resultado. No se propaga ni elimina un milestone por inferencia. | P1 |
| H2-06 | Paginar descendientes incluyendo un descendiente archivado y sin contenido completo. | El inventario y cierre lo consideran. Un descendiente archivado incompleto bloquea el cierre y uno archivado ya completo no se pierde. | P0 |
| H2-07 | Ejecutar inventario de una jerarquía legada con relación inválida. | El inventario produce un plan por ID, conserva URLs y no reparenta ni elimina. La excepción queda en `CLARIFICATION_REQUIRED`. | P0 |
| H2-08 | Repetir discovery con IDs públicos duplicados, UUID duplicado o parent que cambia durante reread. | El adaptador rechaza la identidad ambigua o el drift, no mezcla ramas y no crea recibo exitoso. | P0 |

## Fase 3, contenido y evidencia

| ID | Caso accionable | Oráculo de aceptación | Prioridad |
| --- | --- | --- | --- |
| C3-01 | Componer una tarjeta de Feature y una Subfeature nuevas. | La descripción contiene título breve, `# Requirements`, criterios observables y las secciones `# Implementation`, `## Non-Code Changes` y `# Documents` cuando aplican. | P1 |
| C3-02 | Pasar una tarjeta en Testing con criterios parcialmente verificados. | El checklist conserva el texto, reinicia el estado para la ronda de Testing y solo marca cada criterio con evidencia independiente. | P0 |
| C3-03 | Vincular PRD, Technical Design, Test Plan y evidencia de roles por ownership. | Cada documento relevante aparece en `Documents` de la tarjeta que lo posee. El detalle permanece en el repositorio y no se crea un documento Linear sustituto. | P1 |
| C3-04 | Adjuntar dos commits relevantes, un commit irrelevante y un commit local. | Solo se adjunta evidencia relevante. Cada Resource usa la primera línea exacta y URL completa. El commit local se distingue como publicación pendiente. | P0 |
| C3-05 | Reaplicar composición sobre una tarjeta con secciones, checklists, labels y Resources existentes. | Se preservan criterios completados respaldados, contenido no administrado y metadata ajena. No se reemplaza una colección completa para cambiar un campo. | P0 |
| C3-06 | Leer una tarjeta que ya contiene Resources con el mismo commit en URL corta y URL completa. | Se deduplica por repositorio y hash completo, y se conserva el recurso válido que ya tiene título correcto. | P1 |

## Fase 4, PR completo, PR parcial y cierre posmerge

La preparación del PR debe recibir un `DeliveryScope` explícito. El caso no pasa por inferir la lista desde títulos, fechas, commits o el orden del board.

| ID | Caso accionable | Oráculo de aceptación | Prioridad |
| --- | --- | --- | --- |
| D4-01 | Preparar un PR completo con Feature sin hijos y luego con Feature, Subfeature y Bug. | Todas las tarjetas incluidas tienen implementación, pruebas, revisión, CI, requisitos verificados, head revisado y evidencia actual. `deferred` está vacío y el gate permite Ready for Merge. | P0 |
| D4-02 | Quitar una prueba, un requisito, una revisión, CI o una tarjeta del scope completo. | El gate bloquea Ready for Merge y explica el ID o evidencia faltante. No se marca Done por el solo hecho de que exista un commit. | P0 |
| D4-03 | Solicitar `partial` sin aprobación humana. | El gate rechaza antes del PR o merge. No se crea una aprobación implícita desde el comentario, el enlace a una tarjeta o la decisión del agente. | P0 |
| D4-04 | Aprobar `partial` con IDs incluidos y aplazados, motivo, impacto, actor, fecha, head revisado, head final y URL del PR. | La aprobación queda en PR, `DELIVERY_SCOPE.json` y recibo. Las tarjetas incluidas siguen exigiendo Testing, Review y CI completos. | P0 |
| D4-05 | Cambiar IDs, scope, código o head después de la aprobación parcial. | El digest o comparación de scope invalida la aprobación. Se requiere una nueva aprobación y no se usa la anterior para mergear. | P0 |
| D4-06 | Reconciliar un merge completo. | Se verifica el head integrado, se cierran primero las tarjetas más específicas con fase `Complete` y luego los padres. | P0 |
| D4-07 | Reconciliar un merge parcial autorizado. | Solo los IDs incluidos pasan a `Done` y `Complete`. Los aplazados siguen abiertos y la Feature sigue abierta si conserva requisitos. | P0 |
| D4-08 | Reconciliar dos PR parciales y un PR final para la misma Feature. | Cada `deliveryId` conserva head y IDs. La Feature no se cierra hasta que el conjunto acumulado cubre todos los requisitos y no quedan pendientes. | P0 |
| D4-09 | Completar el merge y hacer fallar la actualización de Linear después de la intención. | El journal conserva `deliveryId`, digest e IDs pendientes. El replay relee antes de escribir, no duplica la transición y solo emite éxito tras verificar. | P0 |
| D4-10 | Intentar cierre con descendiente archivado o extranjero no incluido en el scope. | La enumeración completa bloquea el cierre o solicita aclaración. Nunca se omite un descendiente por estar fuera de la primera página. | P0 |

## Recuperación, conflictos y regresión

| ID | Caso | Resultado esperado |
| --- | --- | --- |
| R-01 | Crash después de registrar intención y antes de `save_issue`. | El replay con el mismo mutation ID busca el marker o estado existente antes de crear. No hay duplicado. |
| R-02 | Timeout después de la escritura y antes del reread. | El resultado queda ambiguo, no hay recibo de éxito hasta verificar y un retry con digest igual produce `recovered` o `replayed`. |
| R-03 | Mutation ID reutilizado con digest distinto. | La solicitud se rechaza sin llamada al proveedor y conserva el journal original. |
| R-04 | Respuesta parcial, JSON inválido, cursor repetido o cursor faltante. | El caso falla cerrado, reporta la causa y no avanza el Status ni la fase. |
| R-05 | Conflicto de título de Resource, assignee cambiado o prioridad cambiada por otro escritor. | El plan se bloquea por conflicto y exige nueva lectura o decisión. No sobrescribe estado ajeno. |
| R-06 | Fallo de publicación del recibo externo después de completar la mutación durable. | Se conserva la intención y finalización locales. El retry idéntico repara la publicación sin segunda mutación. |
| R-07 | Ejecutar la suite preservada de Jira después de cada slice Linear. | Schemas, ACLI fixtures, relaciones `Child`, fase única, handoffs, recovery y cierre de Jira siguen verdes. Ningún test Linear invoca ACLI. |
| R-08 | Revertir localmente la implementación y ejecutar regresiones. | El rollback no borra links, no deshace asignaciones remotas automáticamente y no altera Jira. Las limitaciones quedan documentadas. |

## Orden de ejecución

1. Validar schemas y configuración, incluyendo lectura compatible de recibos históricos.
2. Ejecutar tests unitarios de normalización, prioridad, UUID, Resources, digest, herencia y límites del grafo.
3. Ejecutar contratos del adaptador con fixtures estatales y respuestas MCP paginadas.
4. Ejecutar los tests de `tracker-mutate.sh`, recovery, publicación de recibos y cierres.
5. Ejecutar regresiones provider-neutral y Jira, incluyendo sintaxis, `git diff --check` y la suite configurada de validación.
6. Ejecutar charters manuales con fixtures para preservación, conflictos, migración y scope completo o parcial.
7. Si el usuario autoriza después una prueba viva, validar primero doctor y scope en modo lectura, usar un proyecto que empiece por `Clowder Disposable`, capturar recibos sanitizados y cancelar el residuo. La ausencia de estados canónicos debe detener el charter antes de cualquier escritura.

No se agrega una prueba de UI en esta Feature. Si una futura entrega cambia una interfaz, deberá pasar por `verify-feature-ui` y `use-playwright` como subskills de `verify-feature`, con evidencia separada.

## Evidencia requerida y reporte de defectos

Para cada caso se conservan el ID, fixture o input mínimo, comando, head probado, resultado, digest o mutation ID sanitizado, recibo, snapshot antes y después, y referencia al requisito afectado. Se excluyen tokens, OAuth, `.env`, correos y descripciones ajenas.

Un defecto Tester debe registrar severidad, reproducción exacta, resultado observado, resultado esperado, fuente normativa y evidencia. `P0` bloquea integridad, seguridad, duplicación, autorización o cierre incorrecto. `P1` impide una aceptación principal o deja recuperación incierta. `P2` afecta una ruta secundaria sin corromper estado. Un hallazgo no se corrige desde este plan y no se acepta evidencia del Developer como verificación independiente.

## Entrada, salida y bloqueos

Testing inicia cuando el Technical Design, este plan y el contrato del adaptador están disponibles, el head de implementación está identificado y existen fixtures para identidad, metadata, grafo y entrega. La autenticación real de Linear no es un requisito para la fase local.

Testing termina cuando A1 a A10 tienen evidencia actual, todos los casos P0 y P1 pasan o tienen defecto reproducible aceptado por el Orchestrator, Jira conserva sus regresiones verdes, y el Reviewer recibe un handoff con el head exacto. Una prueba viva faltante es una limitación externa documentada, no una aprobación implícita.

El handoff al Orchestrator debe declarar `STATUS`, `SOURCES`, `OUTPUTS`, `EVIDENCE`, `DECISIONS`, `ASSUMPTIONS`, `RISKS`, `QUESTIONS` y `NEXT_GATE`. El siguiente gate es la implementación de Fase 1 seguida de Testing independiente con este plan.

### Evidencia automatizada de la pre-validación de Fase 4

`dev/tests/linear-delivery-scope.test.mjs` cubre la cobertura exacta de Feature y descendientes, heads actuales de Reviewer y CI, duplicados de evidencia, digest obligatorio para `partial`, actor HITL configurado y verificación de un recibo anterior real. `dev/tests/linear-delivery-reconciliation.test.mjs` cubre entrega completa con cierre hoja a raíz y replay, entrega parcial con pendientes, rechazo preflight de un padre incluido con hijo aplazado y evidencia previa de otro head. `dev/tests/linear-adapter.test.mjs` y `dev/tests/linear-delivery-reconciliation.test.mjs` también cubren transiciones directas que rechazan descendientes nativos aplazados u omitidos antes de cualquier escritura. La aceptación independiente de Tester y Reviewer y la prueba viva siguen pendientes.

La remediación de D-005 agrega la partición disjunta compartida para scopes y receipts, cardinalidad de `deferred` según el modo y una regresión de evidencia histórica solapada. El adaptador reutiliza la verificación completa de merge para transiciones directas a `Done`, relee el subárbol nativo y exige `Reviewer` para tarjetas que no son Feature. El gate de Ready for Merge de Linear exige migración cuando falta `linear.user` y siempre requiere el binding versionado de `DELIVERY_SCOPE.json`. La suite focal de entrega, cierre y gate pasa localmente, junto con el charter determinista, pero estos resultados pertenecen al Developer y requieren retest independiente.
