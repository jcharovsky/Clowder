# Reviewer Evidence

| Campo | Valor |
| --- | --- |
| STATUS | Bloqueado. La implementación no está lista para aprobarse. |
| Head revisado | `98d01784d3ca7a75616455b4a01051e76b0bc093`. |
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

## NEXT_GATE

Reviewer → Developer para Remediation. Corregir P0 y P1, agregar regresiones de cero escrituras y repetir Testing independiente sobre un head posterior. Después, ejecutar nuevamente Reviewer sobre el mismo head probado.
