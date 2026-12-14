# Reviewer Evidence

| Campo | Valor |
| --- | --- |
| STATUS | Bloqueado. R1 y R2 fueron corregidos, pero la vía multi-entrega tiene un nuevo bloqueo P1. |
| Head de código revisado | `624aec5416fcf1e0e85cfff12cda7c9b66c1363f`. |
| Evidencia vigente | `8551b4ea25046e419173de8b495b1a509f755ce8`. |
| Base | `3f94ba7fe9496e3b5e8a969f86e4f024ac68c7c5`. |
| Alcance | Reconciliación Linear, entrega completa o parcial, pruebas de merge y cierre. |
| Entorno | Fixtures locales y harness temporal. Sin `.env`, OAuth, servicios live, escrituras remotas, commit o push. |

## SOURCES

- `dev/linear-compatibility/PRD.md`.
- `dev/linear-reconciliation/PLAN.md`.
- `dev/linear-reconciliation/TECHNICAL_DESIGN.md`.
- `dev/linear-reconciliation/TEST_PLAN.md`.
- `dev/linear-reconciliation/TESTER_EVIDENCE.md`.
- `AGENTS.md`, `CONTEXT.md`, `JIRA_RULES.md`, `QUALITY_GATES.md` y `DEVELOPMENT_WORKFLOW.md`.
- `UPSTREAM_SKILLS.md` y los skills revisados `code-review`, `codebase-design` y `domain-modeling`, usados como referencias metodológicas bajo las adaptaciones de Clowder.
- Diff `3f94ba7...98d0178` y el resultado de validación completa reportado por el Orchestrator.

## Spec

### P0. El adaptador permite cerrar un padre con hijos aplazados

**Evidencia.** `scripts/reconcile-delivery.mjs:83` rechaza correctamente un padre incluido con un hijo diferido, pero `LinearAdapter.validateDeliveryProof` en `scripts/linear-adapter.mjs:317-320` solo verifica que el issue figure en `delivery-scope.included`. No inspecciona los descendientes nativos del issue ni exige que estén incluidos, cerrados y en fase `Complete`.

**Reproducción.** Un harness aislado con una Feature `TEAM-1`, un `Subfeature` `TEAM-2`, un Bug `TEAM-3`, scope `partial` con `TEAM-1` y `TEAM-2` incluidos y `TEAM-3` diferido, y un PR mergeado verificado envió una transición directa de `TEAM-2` desde `Reviewer` a `Done/Complete`. La mutación fue aceptada con `mode: applied` y ejecutó un `save_issue`. El mismo escenario por `reconcileDelivery` fue rechazado, por lo que existe un bypass en el seam público del adaptador.

**Fuente violada.** `PLAN.md`, sección 4, exige actualizar primero hojas y luego padres, mantener abiertos los pendientes y cerrar solo trabajo entregado y verificado. `TECHNICAL_DESIGN.md:187` exige que la reconciliación cierre por IDs sin cerrar antes de tiempo. `TEST_PLAN.md`, D4-07 y D4-10, exige preservar padres abiertos cuando hay descendientes pendientes.

**Resultado requerido.** Compartir la comprobación de descendientes entre `reconcileDelivery` y toda transición no-Feature a `Done`, o rechazar el proof si el issue tiene descendientes nativos fuera de `included` o no `Done/Complete`. Añadir una regresión que verifique cero escrituras para el padre incluido con hijo aplazado.

### P1. Ready for Merge puede omitir DeliveryScope en una configuración Linear sin usuario válido

**Evidencia.** `scripts/check-feature.sh:47-49` define `managed_linear=true` solo cuando `linear.user` tiene un UUID no nulo. En `scripts/check-feature.sh:254-259`, la exigencia de `DELIVERY_SCOPE.json` depende de ese booleano. `schemas/project.schema.json` permite que `linear.user` falte, y `linear-health.mjs` bloquea las escrituras nuevas, pero el gate Ready for Merge puede continuar sin scope si el manifiesto tampoco lo declara.

**Fuente violada.** `TECHNICAL_DESIGN.md:183` exige que el gate de una configuración Linear gestionada valide `linear.user` y el binding `feature.delivery-scope: DELIVERY_SCOPE.json`. El flujo posmerge de `PLAN.md:55-58` necesita el scope para reconciliar por ID y mantener pendientes abiertos.

**Resultado requerido.** Hacer que el gate falle cerrado ante una configuración Linear sin `linear.user` elegible, o exigir siempre el DeliveryScope para `tracker.provider: linear` y rechazar la generación de un recibo Ready for Merge sin él.

## Standards

No se observan incumplimientos duros de las reglas documentadas en el diff. El resultado se mantiene bloqueado por los hallazgos de Spec anteriores. La densidad de algunas funciones nuevas, especialmente `validateDeliveryProof` y `reconcileDelivery`, es una sugerencia de mantenibilidad, no un bloqueo independiente.

## EVIDENCE

- `CLOWDER_LINEAR_LIVE=0 node --test --test-name-pattern='partial scope rejects|direct child Done transition|historical partial evidence rejects' dev/tests/linear-delivery-scope.test.mjs dev/tests/linear-delivery-reconciliation.test.mjs`: 3 pasaron, 0 fallaron.
- El harness adversarial del P0 no llamó servicios externos. Observó una transición aceptada y un `save_issue` en el fake Linear.
- `git diff --check 3f94ba7...98d0178`: pasó.
- La validación completa del Orchestrator sobre el head final fue reportada como exitosa, con 179 tests Node, 24 Bats y 2 pruebas live omitidas por opt-in. Esa evidencia no cubre el caso adversarial P0.

## DECISIONS

- No aprobar Spec ni recomendar Ready for Merge.
- No modificar código ni crear una tarjeta de defecto desde este Reviewer local.
- Mantener la revisión en estado bloqueado hasta un head nuevo con guard común y regresiones independientes.

## ASSUMPTIONS

- La transición pública del adaptador es un seam soportado y debe respetar las mismas reglas de cierre que `reconcileDelivery`.
- Un padre con un descendiente diferido no puede pasar a `Done/Complete`, aunque el PR y la evidencia de ese padre sean válidos.

## RISKS

- El P0 permite cerrar prematuramente una tarjeta padre y rompe la integridad de una entrega parcial autorizada.
- El P1 permite avanzar un merge sin los datos versionados necesarios para reconciliar Linear después del merge.
- La prueba live de Linear sigue bloqueada por prerrequisitos externos y no fue usada como aprobación implícita.

## QUESTIONS

- Ninguna para reproducir el bloqueo. El Orchestrator debe decidir si la corrección se implementa en el adaptador común o en un guard compartido invocado por ambos caminos.

## Retest de R1 y R2

R1, el bypass de cierre directo de un padre con descendientes aplazados, queda cerrado. `validateDeliveredDescendants` ahora relee el subárbol nativo y rechaza descendientes diferidos, omitidos o no `Done/Complete` antes de cualquier escritura. R2, la omisión de `DeliveryScope` o de `linear.user` en Ready for Merge, queda cerrado. El gate Linear ahora falla cerrado ante ambas condiciones.

### Nuevo P1. La reconciliación multi-entrega rechaza receipts históricos válidos de la Feature

**Evidencia.** El primer PR de una Feature genera un Ready for Merge con `tracker-id` igual a la Feature, porque `check-feature.sh` toma `feature.tracker-id`. `reconcile-delivery.mjs:27` exige la misma identidad para el receipt mergeado. Sin embargo, `delivery-scope.mjs:45` exige que un receipt histórico usado por `previously-verified` tenga `tracker-id === item.id`. En una segunda entrega válida, un receipt de la Feature con `delivery-scope.included` que contiene `TEAM-2` y `TEAM-3` es rechazado cuando se usa como evidencia histórica de esos hijos.

**Reproducción.** Un harness independiente creó una Feature `TEAM-1`, un `Subfeature` `TEAM-2` y un Bug `TEAM-3`. La primera entrega parcial incluyó `TEAM-2` y `TEAM-3`, dejó `TEAM-1` aplazada y se reconcilió correctamente. La segunda entrega completa incluyó los tres IDs y usó el Ready for Merge de la primera entrega como `previously-verified` para `TEAM-2` y `TEAM-3`. El segundo paso falló antes de las transiciones con `previous delivery receipt is not bound to the verified Linear issue`.

**Fuente violada.** `TEST_PLAN.md`, D4-08, exige que dos PR parciales y un PR final acumulen sus `deliveryId`, heads e IDs y cierren la Feature solo cuando el conjunto cubra todos los requisitos. `TECHNICAL_DESIGN.md:187` exige conservar la evidencia de cada PR y cerrar el conjunto acumulado. El receipt histórico ya está vinculado a la Feature y su `delivery-scope.included`, por lo que exigir que su `tracker-id` sea cada hijo impide el contrato multi-entrega.

**Resultado requerido.** Validar el receipt histórico contra la Feature actual y exigir que su binding de entrega incluya el issue verificado, sin exigir que `tracker-id` sea el ID del hijo. Agregar una regresión con receipts canónicos generados para la Feature y verificar el cierre hoja a raíz en la segunda entrega.

## Retest EVIDENCE

- `CLOWDER_LINEAR_LIVE=0 node --test --test-name-pattern='complete delivery|partial delivery|Feature closure requires|direct parent Done transition|Linear setup, recovery and gates' dev/tests/linear-delivery-reconciliation.test.mjs dev/tests/linear-adapter.test.mjs dev/tests/linear-integration.test.mjs`: 6 pasaron, 0 fallaron.
- Harness independiente de R1: una transición directa del padre con hijo diferido devolvió `delivery proof defers native descendant TEAM-3 of TEAM-2`, conservó `Reviewer` y registró cero `save_issue` o `save_comment`.
- Harness independiente multi-entrega: la primera entrega parcial se reconcilió, y la segunda falló antes de escribir por el binding histórico demasiado estricto descrito arriba.
- La evidencia Tester `8551b4e` registra 65 pruebas focales, 56 pruebas de adaptador e integración, y el resultado completo del Orchestrator con código `624aec5`. No hubo `.env`, OAuth, live ni escrituras remotas.
- `git diff --check`: pasó.

## Retest DECISIONS

- R1 y R2 quedan aceptados focalmente.
- Spec sigue bloqueado por el nuevo P1 multi-entrega.
- Standards no presenta incumplimientos duros.
- No se recomienda Ready for Merge ni aprobación final hasta corregir y retestear el binding histórico.

## Retest NEXT_GATE

Reviewer → Developer para Remediation del P1 multi-entrega. Tester debe repetir D4-08 con receipts canónicos de Feature. Luego Reviewer debe reevaluar el mismo head de código, con la limitación live todavía documentada.

## Revisión final de la evidencia histórica y del gate CLI

### STATUS

R3 y el P1 del gate CLI quedan aceptados en el código de `4a553105065fe1405cdf547ba8910f27d8de2928`. La revisión independiente no mantiene bloqueadores de Spec ni de Standards.

### SOURCES

- `PLAN.md`, `TECHNICAL_DESIGN.md`, `TEST_PLAN.md` y `TESTER_EVIDENCE.md`.
- `scripts/delivery-scope.mjs`, `scripts/merge-proof.mjs`, `scripts/check-delivery.sh` y `scripts/reconcile-delivery.mjs`.
- Commit de código `4a55310` y evidencia de Tester `cb7f4cb`.

### EVIDENCE

- La secuencia de entrega parcial seguida de entrega completa acepta el recibo canónico de la Feature, comprueba que cada tarjeta histórica esté en `included`, conserva las tarjetas aplazadas abiertas y cierra hojas antes de la raíz. El foco de scope y reconciliación pasó 14 pruebas, y adaptador y cierre pasaron 79.
- El gate CLI con `--repo` carga la configuración completa y el runner del adaptador. Reutiliza `verifyGitHubMergeEvidence`, rechaza un PR `OPEN` y acepta el mismo recibo cuando el PR está `MERGED`, con comentario publicado, checks, head y commit integrado verificables. El caso de comentario de otro repositorio falla antes de una llamada al proveedor.
- El foco final ejecutado sobre el código pasó 7 pruebas. La validación completa del Orchestrator pasó 183 pruebas Node, 24 pruebas Bats locales y omitió únicamente las 2 pruebas live por opt-in. La suite portable de Jira también pasó.
- `node --check`, `bash -n`, ShellCheck y `git diff --check` pasaron. No se usaron `.env`, servicios live, Jira remoto, Linear remoto ni escrituras remotas.

### SPEC

No se observan incumplimientos en el foco revisado. Los recibos históricos tienen una identidad de Feature coherente, binding de scope consistente y verificación GitHub equivalente en el gate CLI y en la reconciliación posmerge.

### STANDARDS

No se observan incumplimientos duros. El adaptador conserva el seam de verificación compartido y la ruta CLI delega en el mismo módulo en lugar de duplicar reglas.

### DECISIONS

- R3 y el P1 del gate CLI quedan cerrados.
- No se recomienda una aprobación live. La validación operativa de Linear sigue requiriendo un proyecto descartable autorizado con equipo, estados y grupos canónicos.
- No hubo cambios remotos, merge ni push.

### NEXT_GATE

La reconciliación local queda lista para la aprobación humana del código revisado. La prueba live permanece pendiente de autorización y configuración externa.
