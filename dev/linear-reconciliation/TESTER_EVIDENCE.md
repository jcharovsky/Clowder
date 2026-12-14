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

## Verificación independiente de F2, F3 y F4

| Campo | Valor |
| --- | --- |
| STATUS | Bloqueado por un defecto P0 reproducible en la validación de evidencia histórica. |
| Head probado | `1c858c67e6a22b290876ced459ea7c3c42c721fd`. |
| Rama | `feat/linear-compatibility`. |
| Entorno | Node local con fixtures estatales y harnesses temporales. No se usaron `.env`, OAuth, servicios live, UI, ni APIs remotas. |
| Autorización Git | Sin commit y sin push para este registro. |

### SOURCES

- [Plan de reconciliación](PLAN.md).
- [Technical Design](TECHNICAL_DESIGN.md).
- [Test Plan](TEST_PLAN.md).
- [PRD de Linear](../linear-compatibility/PRD.md).
- [Developer Evidence](../linear-compatibility/DEVELOPER_EVIDENCE.md), usado como contexto y no como prueba independiente.
- [CONTEXT](../../CONTEXT.md), [JIRA_RULES](../../JIRA_RULES.md), [verify-feature](../../skills/verify-feature/SKILL.md) y [diagnosing-bugs](../../skills/diagnosing-bugs/SKILL.md).

### OUTPUTS

- Verificación focal independiente de cierre de jerarquía, contenido, scope de entrega, reconciliación completa, reconciliación parcial, replay y recuperación.
- Un oracle adversarial temporal para una evidencia histórica con alcance inconsistente. El harness se ejecutó desde `/tmp` y fue eliminado.
- Este registro de evidencia, sin cambios de producto ni de tests permanentes.

### EVIDENCE

Comando focal ejecutado:

```text
CLOWDER_LINEAR_LIVE=0 node --test dev/tests/linear-delivery-scope.test.mjs dev/tests/linear-delivery-reconciliation.test.mjs dev/tests/linear-closure.test.mjs dev/tests/linear-content.test.mjs dev/tests/linear-reconciliation.test.mjs
```

Resultado observable: `61` tests pasaron, `0` fallaron, `0` cancelados y `0` omitidos en `3499.255084 ms`.

La cobertura focal pasó en los siguientes grupos:

- F2: Features sin hijos, jerarquía nativa Feature → Subfeature → Bug, descendientes archivados, paginación completa, detección de ciclos, duplicados, drift de identidad, proyecto, equipo, milestone, fase y preservación de issues extranjeros.
- F3: composición breve de contenido, requisitos observables, documentos pendientes, Resources de commits publicados, preservación de links ajenos, deduplicación y replay de planes serializados.
- F4: scope completo y parcial, cobertura exacta, heads de Review y CI, aprobación HITL ligada por digest, verificación de merge, cierre hoja antes de raíz, pendientes diferidos, múltiples heads, tampering de head o receipt y replay sin nuevas escrituras.
- F1 de soporte: migración histórica, cero escrituras ante snapshot legado, prioridad explícita, inferida e heredada, assignee elegible, Resources y stale metadata.

Todas las pruebas focales usaron `fakeTool` y estado local. Las llamadas `save_issue` y `save_comment` quedaron confinadas a fixtures, sin servicios ni mutaciones remotas. `git diff --check` pasó antes de registrar esta evidencia.

### DEFECTS

#### D-005, P0, una evidencia histórica con un issue simultáneamente incluido y diferido puede autorizar el cierre

Fuente normativa: `TEST_PLAN.md` exige que la entrega parcial conserve abiertos los IDs aplazados y que el cierre use evidencia de entrega válida. `delivery-scope.mjs:43-48` solo verifica que el issue aparezca en `receipt.delivery-scope.included`, pero no rechaza que también aparezca en `deferred`. `schemas/ready-for-merge-receipt.schema.json:87-109` declara ambas listas como únicas internamente, pero no exige que sean disjuntas.

Reproducción exacta del oracle adversarial temporal:

1. Crear un receipt Ready for Merge con `delivery-scope.mode: partial`, `included: ["LIN-1"]` y `deferred: ["LIN-1"]`. El receipt conserva resultado `passed`, hashes válidos, PR válido y `tracker-id: LIN-1`.
2. Crear un `DELIVERY_SCOPE.json` completo para `LIN-1`, retirar su evidencia actual de Reviewer y agregar `previously-verified` con el digest del receipt anterior.
3. Ejecutar `validateScopeFile` con Feature, head y PR coincidentes.
4. Resultado observado: `{"accepted":true,"mode":"complete","priorDeferred":["LIN-1"]}`.
5. Un segundo oracle Ajv confirmó que el receipt inconsistente es aceptado por el schema actual, con `schemaAcceptsOverlappingScope: true` y `errors: null`.

Resultado esperado: rechazo antes de cualquier reconciliación, porque una tarjeta que figura como diferida no puede satisfacer una prueba de entrega previa. Resultado observado: la prueba se acepta como `previously-verified`, por lo que `reconcileDelivery` puede usarla para cerrar o mantener cerrada la tarjeta sin evidencia independiente actual.

Impacto: una evidencia histórica semánticamente inválida puede eludir la protección de entrega parcial y producir un cierre incorrecto. No se ejecutó ninguna escritura para demostrar el bypass, por lo que el hallazgo permanece reproducible y bloquea la aceptación hasta que el guard y el schema rechacen intersecciones entre `included` y `deferred`.

### DECISIONS

- F2, F3 y F4 pasan el foco automatizado local en el head probado.
- D-005 bloquea el gate de Testing por integridad de cierre. Debe corregirse antes de Reviewer.
- La suite global observada por el Orchestrator no se repitió en este rol. Su resultado independiente reportado fue `176/177`, con un fallo en el charter determinista de `dev/tests/linear-integration.test.mjs:115`, separado del foco F2–F4.
- La prueba viva de Linear sigue fuera de alcance y no se realizó ninguna escritura remota.

### ASSUMPTIONS

- Un receipt histórico usado por `previously-verified` debe cumplir la misma separación de `included` y `deferred` que el scope de la entrega que lo emitió.
- La aceptación de `validateScopeFile` es el seam correcto para detectar el bypass, porque precede las transiciones de `reconcileDelivery`.

### RISKS

- D-005 afecta autorización e integridad de cierre, aunque el oracle no mutó un proveedor real.
- El fallo global del charter mencionado arriba requiere una disposición separada. No fue corregido desde Testing.
- Sin un proyecto Linear descartable con estados canónicos, la aceptación viva permanece bloqueada por prerrequisito externo.

### QUESTIONS

- ¿Debe el schema compartido rechazar explícitamente toda intersección entre `included` y `deferred`, además del guard de `validateScopeFile`?
- ¿La corrección debe invalidar también cualquier receipt histórico `complete` con `deferred` no vacío?

### NEXT_GATE

Developer debe corregir D-005 con un guard de cero escrituras y una regresión para receipts históricos inconsistentes. Tester debe repetir el foco de F4 y confirmar que el caso adversarial falla cerrado. Reviewer queda bloqueado hasta ese retest.

## Developer remediation handoff for D-005 and direct Done proof

| Campo | Valor |
| --- | --- |
| STATUS | Remediado localmente. Pendiente de retest independiente del Tester. |
| Head de implementación | Se registra en el commit de remediación. |
| Alcance | Particiones de DeliveryScope y receipts históricos, guard directo de `Done`, verificación real del merge y charter descartable. |
| Entorno | Fixtures locales y charter determinista. No se usaron `.env`, OAuth, servicios live ni UI. |

### OUTPUTS

- `scripts/delivery-scope-contract.mjs` centraliza la validación de IDs únicos y particiones disjuntas.
- Los schemas aplican cardinalidad coherente entre `complete` y `partial`.
- `validateScopeFile` rechaza un receipt histórico con el mismo ID en `included` y `deferred`.
- `LinearAdapter.validateDeliveryProof` reutiliza la verificación de PR mergeado, comentario publicado, repositorio, review policy, merge commit y ancestry local.
- Una tarjeta no-Feature solo puede pasar a `Done` desde `Reviewer` y con fase `Complete`.
- El charter recorre los cinco estados de rol, rechaza `Done` sin proof y verifica cero escrituras antes de cancelar el residuo descartable.

### EVIDENCE

| Comando | Resultado observable |
| --- | --- |
| `node --test dev/tests/linear-adapter.test.mjs dev/tests/linear-closure.test.mjs dev/tests/linear-delivery-scope.test.mjs dev/tests/linear-delivery-reconciliation.test.mjs` | 89 pasaron, 0 fallaron. |
| `node --test --test-name-pattern='disposable native charter' dev/tests/linear-integration.test.mjs` | 1 pasó, 0 fallaron. |
| `git diff --check` y `node --check` de los módulos modificados | Pasaron. |

La regresión histórica reproduce D-005 y falla cerrada antes de cualquier mutación. La regresión de transición directa a `Done` devuelve un PR no mergeado y conserva cero `save_issue` y `save_comment`.

### NEXT_GATE

Tester debe repetir el foco F4 y confirmar D-005 y el guard directo contra un head nuevo. Reviewer permanece bloqueado hasta ese resultado.

## Retest independiente de remediación

| Campo | Valor |
| --- | --- |
| STATUS | F2, F3 y F4 focales aceptados en `1fb3bd0839a0ba70575ac19120749583fe763eae`. El bloqueo D-005 queda cerrado. |
| Entorno | Fixtures locales y charter determinista. Sin `.env`, OAuth, servicios live, APIs remotas, commits, push ni delegación. |
| OUTPUTS | Evidencia agregada por Tester. No se modificó código de producto ni fixtures. |

### EVIDENCE

- `CLOWDER_LINEAR_LIVE=0 node --test dev/tests/linear-delivery-scope.test.mjs dev/tests/linear-delivery-reconciliation.test.mjs`: 10 pasaron, 0 fallaron.
- El caso `historical partial evidence rejects an issue listed as both included and deferred` pasó y rechazó la intersección antes de cualquier reconciliación.
- El caso `a direct child Done transition still requires the verified merged PR proof` pasó. Un PR `OPEN` sin `mergeCommit` fue rechazado antes de `save_issue` o `save_comment`, y el child permaneció en `Reviewer`.
- El charter `disposable native charter traverses planning, issue hierarchy, all player states and verified cleanup` pasó, 1 de 1, en `4.7 s`. La limpieza del fixture fue verificada.
- El foco F4 completo, incluyendo entrega completa, parcial, replay, tampering, heads previos, particiones y child directo, quedó en verde.
- Las mutaciones observadas en el charter fueron exclusivamente del `fakeTool` local. No hubo escrituras remotas. `git diff --check` pasó y el worktree permanece limpio antes de anexar este registro.

### DECISIONS

- D-005 queda cerrado. El guard compartido y la regresión rechazan receipts históricos con intersección entre `included` y `deferred`.
- El guard independiente de transición directa confirma que ningún child puede pasar a `Done` sin prueba de PR mergeado verificada.
- El charter fixture ya cubre la ruta de cinco estados y la limpieza determinista. El charter live sigue sujeto a sus prerrequisitos externos.

### ASSUMPTIONS

- El resultado del charter fixture no sustituye la prueba live en un proyecto Linear descartable autorizado.
- El Orchestrator ejecuta la validación completa por separado, por lo que este retest conserva foco independiente y acotado.

### RISKS

- No se observan bloqueantes en el foco solicitado.
- La ausencia de un proyecto live con los siete estados canónicos continúa siendo una limitación externa.

### QUESTIONS

- Ninguna para el retest focal.

### NEXT_GATE

Reviewer puede evaluar el head `1fb3bd0`, sujeto a la validación completa del Orchestrator y a la documentación de la limitación live.

## Retest independiente de los hallazgos de Spec

| Campo | Valor |
| --- | --- |
| STATUS | R1 y R2 aceptados focalmente en `624aec5416fcf1e0e85cfff12cda7c9b66c1363f`. |
| SOURCES | `REVIEW.md`, `PLAN.md`, `TECHNICAL_DESIGN.md`, `TEST_PLAN.md`, `CONTEXT.md`, `JIRA_RULES.md`, `scripts/linear-adapter.mjs`, `scripts/check-feature.sh` y el commit probado. |
| OUTPUTS | Retest independiente documentado en este archivo. No se modificaron archivos de producto, fixtures ni tests existentes. |
| EVIDENCE | Fixtures locales con `fakeTool`, harness independiente en memoria y comandos focales. No se usaron `.env`, OAuth, servicios live, APIs remotas ni Jira. |
| DECISIONS | R1 y R2 pasan el foco solicitado. No se emite una aceptación live. |
| ASSUMPTIONS | La suite completa, ejecutada por el Orchestrator, cubre las regresiones restantes fuera de este retest focal. |
| RISKS | La prueba live sigue pendiente de un proyecto Linear descartable autorizado con estados y grupos canónicos. |
| QUESTIONS | Ninguna para este retest. |
| NEXT_GATE | Reviewer puede repetir la revisión sobre `624aec5`, sujeto a la validación completa del Orchestrator y a la limitación live documentada. |

### EVIDENCE

- `CLOWDER_LINEAR_LIVE=0 node --test dev/tests/linear-delivery-scope.test.mjs dev/tests/linear-delivery-reconciliation.test.mjs dev/tests/linear-closure.test.mjs dev/tests/linear-content.test.mjs dev/tests/linear-reconciliation.test.mjs`: 65 pasaron, 0 fallaron, 0 omitidos.
- `CLOWDER_LINEAR_LIVE=0 node --test dev/tests/linear-adapter.test.mjs dev/tests/linear-integration.test.mjs`: 56 pasaron, 0 fallaron, incluyendo el gate Ready for Merge que exige migración de `linear.user` y `DELIVERY_SCOPE.json` cuando falta cualquiera de los dos.
- El foco de entrega directa pasó 8 de 8. Las variantes de descendiente aplazado y omitido fueron rechazadas antes de cualquier `save_issue` o `save_comment`, y la prueba de child directo sin PR mergeado conservó el estado `Reviewer`.
- El harness independiente agregó un descendiente en estado `Reviewer` y llamó al guard común `validateDeliveredDescendants` con scope completo. Rechazó `unfinished or invalid native descendant` y registró cero escrituras del proveedor.
- `git diff --check` y los checks focales de sintaxis pasaron. Las mutaciones del proveedor quedaron confinadas a fixtures locales.

## Retest independiente del gate CLI de receipts históricos

| Campo | Valor |
| --- | --- |
| STATUS | P1 del gate CLI aceptado en `4a553105065fe1405cdf547ba8910f27d8de2928`. |
| SOURCES | `REVIEW.md`, `PLAN.md`, `TECHNICAL_DESIGN.md`, `TEST_PLAN.md`, `scripts/delivery-scope.mjs`, `scripts/check-delivery.sh`, `scripts/merge-proof.mjs` y el head probado. |
| OUTPUTS | Retest documentado en este archivo. No se modificó código de producto ni fixtures versionados. |
| ENTORNO | Fixture CLI con `gh` falso local. Sin `.env`, OAuth, servicios reales, Linear live, GitHub live, Jira ni escrituras remotas. |

### EVIDENCE

- `CLOWDER_LINEAR_LIVE=0 node --test --test-name-pattern='Linear setup, recovery and gates' dev/tests/linear-integration.test.mjs`: 1 pasó, 0 fallaron en 40.99 s. La prueba invocó el CLI real `check-delivery.sh` dos veces, rechazó un PR `OPEN` antes de aceptar el mismo receipt con PR `MERGED`, y comprobó el binding de comentario, repositorio, head y commit mediante un ejecutable `gh` fixture.
- `node --check scripts/delivery-scope.mjs && node --check scripts/merge-proof.mjs && git diff --check`: pasaron.
- La regresión independiente de `verifyGitHubMergeEvidence` rechazó un comentario de otro repositorio con `published receipt comment does not belong to the merge pull request` y registró cero llamadas al proveedor.
- El foco anterior de reconciliación permanece verde en el head de código: 14 pruebas de scope y reconciliación, y 79 pruebas de adaptador y cierre pasaron antes de este retest.

### DECISIONS

- El P1 sobre receipts históricos no verificados por la ruta CLI queda cerrado. El CLI carga el repositorio, configuración y `runCommand`, y reutiliza el verificador GitHub existente cuando se ejecuta con `--repo`.
- No se realizó una prueba live. La evidencia usa únicamente un fixture local y no constituye aprobación de un proyecto real.

### RISKS

- La prueba live de Linear continúa pendiente de un proyecto descartable autorizado con estados canónicos. El cambio verificado aquí no depende de ese prerrequisito.

### QUESTIONS

- Ninguna para este retest.

### NEXT_GATE

Reviewer puede repetir el foco R3 sobre `4a55310`, sujeto a la suite completa del Orchestrator y a la limitación live documentada.

## Retest independiente de la remediación multi-entrega

| Campo | Valor |
| --- | --- |
| STATUS | La reconciliación multi-entrega pasa en el head `ddb74cf7e33a3fbf8868b3097345b6c761216aeb`. La ruta CLI de validación histórica queda bloqueada por un hallazgo P1. |
| SOURCES | `PLAN.md`, `TECHNICAL_DESIGN.md`, `TEST_PLAN.md`, `REVIEW.md`, `scripts/delivery-scope.mjs`, `scripts/check-delivery.sh`, `scripts/reconcile-delivery.mjs` y el head probado. |
| OUTPUTS | Retest independiente documentado. No se modificó código de producto ni fixtures versionados. |
| ENTORNO | Fixtures y harnesses locales. No se usaron `.env`, OAuth, Linear live, GitHub live, Jira ni escrituras remotas. |

### EVIDENCE

- `CLOWDER_LINEAR_LIVE=0 node --test dev/tests/linear-delivery-scope.test.mjs dev/tests/linear-delivery-reconciliation.test.mjs`: 14 pasaron, 0 fallaron. Incluye una entrega parcial seguida de una entrega completa con receipts canónicos de la Feature, binding de descendientes y cierre hoja a raíz.
- `CLOWDER_LINEAR_LIVE=0 node --test dev/tests/linear-closure.test.mjs dev/tests/linear-adapter.test.mjs`: 79 pasaron, 0 fallaron. Las regresiones relacionadas con identidad, cierre, archivados, paginación y recuperación permanecen verdes.
- Harness independiente con una entrega parcial y una final confirmó que el recibo anterior de la Feature se acepta para los issues incluidos cuando el `delivery-scope` coincide y se rechaza cuando el issue está fuera de `included` o la Feature raíz no coincide.
- `node scripts/delivery-scope.mjs --scope ... --feature LIN-1 --reviewed-head <40-hex> --current-head <40-hex> --pull-request https://github.com/owner/repository/pull/7 --native-descendants ...` aceptó un receipt histórico con forma, digest, head y URL localmente válidos, pero con un PR no mergeado, con salida `ok: true` y sin invocar `gh`.
- La misma entrada con `validateScopeFile` y un `runCommand` falso que devolvía el PR `OPEN` fue rechazada con `pull request is not merged at the verified final head` después de una llamada `gh`. Esto confirma que la comprobación existente funciona cuando se inyecta, pero `scripts/delivery-scope.mjs` no la pasa desde su CLI y `scripts/check-delivery.sh` usa esa ruta.

### P1 reproducible

La ruta CLI `check-delivery.sh` puede aceptar evidencia histórica no verificada por GitHub antes del merge. `validateScopeFile` solo llama `verifyGitHubMergeEvidence` cuando recibe `repo`, `config` y `runCommand`. El `main` de `scripts/delivery-scope.mjs` no entrega esos argumentos, por lo que los receipts históricos se validan por JSON, digest, identidad, scope y URL, sin comprobar comentario publicado, estado `MERGED`, head final, commit integrado ni checks reales. Esto contradice `TECHNICAL_DESIGN.md`, que exige que la evidencia anterior apunte a un recibo Ready for Merge real y que la ruta de preparación conserve esa garantía.

### DECISIONS

- R3 de reconciliación posmerge queda aceptado focalmente en `ddb74cf` para receipts canónicos de Feature y secuencias multi-entrega.
- No recomiendo Ready for Merge mientras la ruta CLI permita pasar un receipt histórico no mergeado sin verificación externa equivalente.
- No se hizo una prueba live. El hallazgo es reproducible con un fake local y no depende de credenciales ni de servicios externos.

### RISKS

- Un receipt histórico fabricado o nunca mergeado puede satisfacer el gate previo al merge, debilitando la evidencia acumulada de una Feature multi-PR.

### QUESTIONS

- Ninguna para reproducir el defecto. Developer debe decidir si `check-delivery.sh` pasa el contexto completo al verificador existente o si el gate CLI debe rechazar evidencia histórica sin verificación.

### NEXT_GATE

Developer debe corregir el P1 y agregar una regresión CLI que rechace un receipt histórico con PR abierto o comentario no publicado. Luego Tester repite este foco y Reviewer evalúa el mismo head.

## Auditoría independiente D4-08, dos PR parciales y uno completo

| Campo | Valor |
| --- | --- |
| STATUS | D4-08 aceptado sobre `4a553105065fe1405cdf547ba8910f27d8de2928`. |
| SOURCES | `TEST_PLAN.md` D4-08, `TECHNICAL_DESIGN.md`, `scripts/reconcile-delivery.mjs`, `scripts/delivery-scope.mjs` y `dev/tests/fixtures/linear-service.mjs`. |
| OUTPUTS | Harness temporal local basado en `serviceState`, `fakeTool`, `LinearAdapter` y `reconcileDelivery`. No se modificó código de producto ni fixtures versionados. |
| ENTORNO | Repositorio Git temporal con Linear falso y GitHub falso. Sin `.env`, OAuth, servicios reales ni escrituras remotas. |

### EVIDENCE

El harness creó una Feature `TEAM-1`, una Subfeature `TEAM-2` y un Bug `TEAM-3`, y ejecutó tres reconciliaciones contra el mismo estado del adaptador:

1. `delivery-one`, modo `partial`, PR 101, head revisado `aaaa…`, head final `bbbb…`, incluidos `TEAM-3`, aplazados `TEAM-1` y `TEAM-2`. El resultado dejó la Feature en `To Do` y abierta.
2. `delivery-two`, modo `partial`, PR 102, head revisado `cccc…`, head final `dddd…`, incluidos `TEAM-2` y `TEAM-3`, aplazado `TEAM-1`. El receipt histórico de `delivery-one` verificó `TEAM-3`, la Feature siguió en `To Do` y abierta.
3. `delivery-three`, modo `complete`, PR 103, head revisado `eeee…`, head final `ffff…`, incluidos `TEAM-1`, `TEAM-2` y `TEAM-3`. Los receipts históricos de `delivery-two` verificaron las hojas y la Feature pasó a `Done` con fase `Complete`.

El harness comprobó que los tres `deliveryId`, heads revisados, heads finales y URLs de PR fueran distintos. También comprobó las inclusiones de cada receipt y que el cierre de la Feature ocurriera únicamente en la tercera entrega. La secuencia produjo tres escrituras `save_issue`, una por cada tarjeta cerrada en el conjunto acumulado.

Salida observable resumida:

```text
delivery-one  partial   rootClosed=false  rootStatus=To Do  transitions=[TEAM-3]
delivery-two  partial   rootClosed=false  rootStatus=To Do  transitions=[TEAM-3,TEAM-2]
delivery-three complete  rootClosed=true   rootStatus=Done  transitions=[TEAM-3,TEAM-2,TEAM-1]
deliveryIds=[delivery-one,delivery-two,delivery-three]
inclusions=[[TEAM-3],[TEAM-2,TEAM-3],[TEAM-1,TEAM-2,TEAM-3]]
finalFeature=Done, finalPhase=Complete
```

### DECISIONS

- D4-08 queda aceptado con dos entregas parciales y una completa, incluyendo receipts históricos, heads y PRs distintos.
- La limitación de no ejecutar Linear live permanece documentada y no afecta esta comprobación del contrato local.

### RISKS

- No se observan bloqueantes en la secuencia multi-entrega local.

### QUESTIONS

- Ninguna.

### NEXT_GATE

Reviewer puede cerrar el foco D4-08 y el Orchestrator puede completar la auditoría del objetivo.
