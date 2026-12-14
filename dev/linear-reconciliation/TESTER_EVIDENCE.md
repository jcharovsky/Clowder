# Tester Evidence

| Campo | Valor |
| --- | --- |
| STATUS | Bloqueado. La Fase 1 no es aceptable hasta resolver los defectos P0 y repetir la verificación independiente. |
| Head probado | `ef8eaf3a0de68cff08fc6d391c14af482d692d15`. |
| Rama | `feat/linear-compatibility`. |
| Alcance | Fase 1 de `dev/linear-reconciliation`, con configuración, identidad humana, metadata, prioridad, Resources, snapshots y recuperación. |
| Entorno | Node local, fixtures estatales, `callTool` falso y repositorios temporales. No se usaron `.env`, OAuth, servicios live ni UI. |
| Autorización Git | Sin commit y sin push para este registro. |

## SOURCES

- [PRD de Linear](../linear-compatibility/PRD.md).
- [Technical Design](TECHNICAL_DESIGN.md).
- [Test Plan](TEST_PLAN.md).
- [Developer Evidence](../linear-compatibility/DEVELOPER_EVIDENCE.md), usado como contexto y no como prueba independiente.
- [CONTEXT](../../CONTEXT.md), [TRACKER_RULES](../../TRACKER_RULES.md) y [JIRA_RULES](../../JIRA_RULES.md).
- Código bajo prueba en `scripts/linear-adapter.mjs`, `scripts/linear-health.mjs` y `schemas/linear-mutation-request.schema.json`.

## OUTPUTS

- Verificación independiente registrada en este único archivo.
- No se editaron archivos de producto, fixtures ni tests existentes.
- No se hicieron mutaciones remotas, cambios de Linear ni cambios de Jira.

## EVIDENCE

### Checks ejecutados

| Comando | Resultado observable |
| --- | --- |
| `node --test dev/tests/linear-reconciliation.test.mjs` | 10 pasaron, 0 fallaron. Cubre paginación de membresía, configuración sin usuario en modo moderno, prioridades `1..4`, rechazo sin prioridad, Resources, replay, stale metadata y milestone opcional. |
| `node --test dev/tests/linear-adapter.test.mjs dev/tests/linear-metadata.test.mjs dev/tests/linear-mcp.test.mjs` | 92 pasaron, 0 fallaron. Incluye wire priority, reads, writes, replay, stale state, malformed responses, seguridad de paths, labels y bridge MCP. |
| `node --test dev/tests/linear-integration.test.mjs` | 8 pasaron, 0 fallaron en 90.9 segundos. Incluye schema, onboarding, health, gates, doctor, dispatcher, charter fixture y smoke local. |
| Harness ephemeral con `serviceState()` y `fakeTool()` para F1 | Reprodujo los defectos D-001 a D-004 sin tocar archivos del repositorio ni servicios externos. Los resultados se detallan abajo. |

### Casos aceptados

- La membresía humana configurada se pagina hasta encontrar el UUID exacto, incluso en una página posterior.
- Una persona configurada inactiva o marcada como bot se rechaza antes de cualquier `save_issue` o `save_comment`.
- Las prioridades nativas `1`, `2`, `3` y `4` se escriben y se leen correctamente. La forma wire `{ value: 3 }` también se normaliza correctamente.
- Una prioridad ausente en una creación gestionada se rechaza antes de escribir. Esto confirma el guard, pero también expone la falta de inferencia descrita en D-004.
- Metadata stale y replay del mismo plan se comportan de forma segura en los fixtures existentes. El replay no agrega un segundo `save_issue`.
- Resources se agregan de forma aditiva, preservan metadata ajena, deduplican por URL y bloquean en preview el mismo URL con título diferente.
- La lectura histórica sin metadata nueva continúa funcionando cuando la configuración gestionada todavía puede descubrirse.

## DECISIONS

- Se bloquea la aceptación de Fase 1 por D-001 y D-002.
- D-003 se trata como defecto P1 si toda asignación explícita debe apuntar a una persona activa y elegible. El diseño actual solo valida esa elegibilidad para `linear.user`, no para un assignee distinto en una edición existente.
- D-004 se trata como defecto P1 porque el diseño exige inferencia autónoma justificable y herencia de prioridad para subtareas, pero el contrato actual no tiene `source: inferred` ni un seam de herencia.
- No se hizo una prueba live. La autorización de esta ejecución se limitó a fixtures locales.

## DEFECTS

### D-001, P0, la configuración histórica permite nuevas escrituras v1 sin metadata gestionada

Fuente: [Technical Design](TECHNICAL_DESIGN.md), sección de compatibilidad y migración, que limita solicitudes antiguas a lectura o recovery y prohíbe crear issues nuevos sin `assignee`, `priority` y `resources`. También aplica F1-02 del [Test Plan](TEST_PLAN.md).

Reproducción exacta:

1. Crear una configuración Linear válida con `project`, `team`, `mcp-server`, `mcp-endpoint`, grupos y siete estados, pero sin `user`, `milestone-policy` ni `hierarchy`.
2. Usar `serviceState()` y `fakeTool()` de `dev/tests/fixtures/linear-service.mjs`.
3. Enviar una solicitud `operation: create`, `schema-version: 1`, actor `Product Manager`, milestone válido, labels de `Intake` y `Clowder Feature`, sin los campos `assignee`, `priority` y `resources`.
4. Ejecutar `new LinearAdapter({repo, config, callTool}).mutate(request, {receiptPath})`.

Resultado esperado: `needs-migration` o bloqueo equivalente antes de la escritura, porque la configuración no habilita nuevas escrituras gestionadas.

Resultado observado: la operación fue aceptada con `mode: applied`, emitió un recibo y ejecutó un `save_issue`. El target normalizado no contenía ninguno de los tres campos gestionados.

Fuente técnica: `scripts/linear-adapter.mjs:118-120` considera gestionada una configuración solo cuando existe `user`, y `scripts/linear-adapter.mjs:220` solo bloquea cuando falta `user` junto con `milestone-policy` o `hierarchy`. `scripts/linear-health.mjs:12` aplica la misma condición incompleta.

Impacto: un consumidor histórico puede crear issues sin responsable humano, prioridad ni Resources, y presentar una migración incompleta como flujo exitoso.

### D-002, P0, un target legado con metadata nueva puede escribir antes de fallar la verificación

Fuente: F1-08, F1-10 y R-05 del [Test Plan](TEST_PLAN.md). La verificación debe rechazar el target antes de cualquier provider write cuando un snapshot legado no contiene los campos nuevos.

Reproducción exacta para `transition`:

1. Usar la misma configuración histórica de D-001 y leer `TEAM-1` desde `serviceState()`.
2. Construir `expected` con la instantánea normalizada sin `assignee`, `priority` ni `resources`.
3. Construir `target` agregando `assignee: 00000000-0000-4000-8000-000000000900`, `priority: 3`, `resources: []`, cambiando Status de `To Do` a `Architect` y Lifecycle Phase de `Intake` a `Development`.
4. Enviar `operation: transition`, actor `Orchestrator`, `item-reference: TEAM-1` y un `receiptPath` externo.

Resultado esperado: rechazo de validación antes de `save_comment` o `save_issue`, con cero provider writes.

Resultado observado: `validateRequest` pasó porque `changed` se calcula con `Object.keys(from)`. La ejecución escribió un comentario de intención y un `save_issue`, cambió el Status a `Architect` y la fase a `Development`, y luego falló con `partial provider write, retry identical request`.

Reproducción exacta para `comment`: conservar el snapshot legado y agregar únicamente la metadata nueva al target, con actor `Product Manager` y body `Compatibility check.`. El flujo escribió el comentario de intención y el comentario de usuario, y luego falló con `target snapshot verification failed`.

Fuente técnica: `scripts/linear-adapter.mjs:226-228` calcula cambios solo sobre las claves presentes en `from`. La comprobación final ocurre después de las escrituras en `scripts/linear-adapter.mjs:340-365`.

Impacto: una solicitud no representable por el snapshot legado puede dejar cambios remotos parciales y comentarios durables aunque nunca produzca un recibo de éxito.

### D-003, P1, una edición acepta un assignee UUID que no pertenece a la membresía activa

Fuente: F1-08 y la regla de identidad humana del [Technical Design](TECHNICAL_DESIGN.md). La configuración valida `linear.user`, pero una edición explícita de assignee debería verificar la elegibilidad del destino si el contrato exige que toda tarjeta tenga una persona activa.

Reproducción exacta:

1. Usar configuración gestionada con `user: 00000000-0000-4000-8000-000000000900` y fixture cuya única persona listada es ese UUID activo.
2. Ejecutar `previewMetadata('TEAM-1', {assignee: '00000000-0000-4000-8000-000000000901'})`.
3. Aplicar el plan con actor `Product Manager`, mutation ID `unknown-assignee` y evidencia `TEST_PLAN.md`.

Resultado esperado si la política es de assignees humanos activos: rechazo antes de `save_issue`, porque el UUID `...901` no aparece en `list_users`.

Resultado observado: la edición fue aceptada, produjo recibo `passed` y asignó `...901`. Solo `...900` había sido devuelto por la membresía del equipo.

Fuente técnica: `scripts/linear-adapter.mjs:98-107` valida únicamente `config.user`. `scripts/linear-adapter.mjs:121-134` valida el formato UUID, pero no la membresía del assignee solicitado.

### D-004, P1, no hay inferencia ni herencia trazable de prioridad

Fuente: `TECHNICAL_DESIGN.md:86-87`, `PLAN.md:24` y F1-07 del [Test Plan](TEST_PLAN.md). El modo autónomo puede inferir prioridad con `source: inferred` y una justificación, y las subtareas deben heredar prioridad y assignee del padre salvo excepción explícita.

Reproducción exacta:

1. Usar configuración gestionada con usuario `...900` y milestone policy `optional`.
2. Enviar una creación Feature con assignee `...900`, Resources `[]`, milestone `null`, pero sin `priority`.
3. Para herencia, repetir con una Subfeature cuyo parent sea `TEAM-1` y omitir la prioridad que el padre ya posee.

Resultado esperado: inferencia o herencia determinista, con razón y fuente conservadas, o una excepción explícita validada.

Resultado observado: ambas solicitudes se rechazan con `managed issue requires priority 1 to 4` y cero provider writes. El schema no contiene `source: inferred`, justificación de prioridad ni una operación de herencia.

Impacto: el caller debe inventar la prioridad completa antes del adaptador, no puede demostrar que fue inferida ni garantizar la herencia definida por el diseño.

## ASSUMPTIONS

- La prueba de Fase 1 usa el fixture local como proveedor determinista y no interpreta el comportamiento del MCP live.
- La distinción entre el assignee humano configurado y el Active Owner de Clowder se mantiene. Los actores usados en requests fueron `Product Manager` y `Orchestrator`, según el Status de cada caso.
- Los recibos temporales y journals de los harnesses vivieron fuera del repositorio y se eliminaron al finalizar cada proceso.

## RISKS

- D-001 y D-002 afectan integridad y recuperabilidad antes de que el Reviewer pueda evaluar las fases posteriores.
- D-003 requiere confirmar si las reasignaciones explícitas pueden apuntar a cualquier UUID o solo a miembros humanos activos del equipo.
- D-004 impide demostrar el requisito de autonomía y herencia aunque el guard de prioridad explícita sea correcto.
- Fases 2 a 4 no se aceptan por inferencia a partir de los checks anteriores. Deben repetirse después de corregir los blockers de Fase 1.

## QUESTIONS

- ¿Una edición explícita puede asignar a cualquier usuario Linear válido, o debe exigir membresía activa y no bot en el equipo configurado?
- ¿La inferencia de prioridad corresponde al adaptador o a un caller superior? Si corresponde al caller, debe existir un campo versionado para `source` y la justificación en el request y recibo.
- ¿La recuperación de una mutación histórica puede reemitir comentarios o solo releer y completar una intención ya iniciada?

## NEXT_GATE

Developer debe corregir D-001 y D-002, aclarar D-003 y D-004, añadir regresiones con oracle de cero provider writes y actualizar la documentación. Luego Tester repite F1-01 a F1-15 en un head nuevo. Reviewer no debe aceptar el gate mientras los P0 permanezcan abiertos.

## Retest de D-001 a D-004

| Campo | Valor |
| --- | --- |
| Head revalidado | `5264971d7d770a72ca512d86749717b43ced60e4`. |
| Comando inicial requerido | `node --test dev/tests/linear-reconciliation.test.mjs`. |
| Resultado inicial | 17 pasaron, 0 fallaron. |
| Alcance de este recheck | D-001, D-002, D-003, D-004, recovery histórica, cero provider writes, Resources y stale metadata. |
| Suite larga | No se repitió, por alcance explícito del recheck. |

### Oráculos independientes

- D-001 nueva escritura histórica: rechazada con `Linear configuration needs migration`, 0 `save_issue` y 0 `save_comment`.
- D-001 recovery histórica: una creación gestionada interrumpida y reintentada con configuración histórica produjo `mode: replayed` y mantuvo exactamente 1 `save_issue`.
- D-002 snapshot legado en `transition`: rechazado con `operation changes undeclared state`, 0 provider writes, Status y labels sin cambios.
- D-002 snapshot legado en `comment`: rechazado con `operation changes undeclared state`, 0 provider writes y 0 comentarios nuevos.
- D-003 assignee no elegible: rechazado con `assignee must be an active human member of the configured team`, 0 provider writes.
- D-004 inferencia: la prioridad ausente se resolvió a `3` y el recibo conservó `source: inferred`.
- D-004 herencia: una Subfeature heredó assignee y prioridad `3` del padre inmediato, y el recibo conservó `source: inherited`.
- Resources y stale metadata: los casos focales del comando inicial pasaron, con deduplicación, preservación y cero sobrescritura stale.

### Disposición

Los defectos D-001, D-002, D-003 y D-004 quedan cerrados para este head. La aceptación independiente focal de Fase 1 pasa. Fases 2 a 4 siguen pendientes y requieren un ciclo Tester separado. El siguiente gate es continuar con la verificación de jerarquía y entrega, no repetir estos blockers.
