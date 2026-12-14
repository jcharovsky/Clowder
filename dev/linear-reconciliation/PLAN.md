# Plan de reconciliación de Use Linear y Clowder

Este plan define el trabajo para adoptar `clowder-use-linear` como guía estable de contenido en Linear. Clowder mantiene la autoridad sobre el flujo, las escrituras, la verificación y el cierre. El alcance de implementación es la integración con Linear. Jira conserva su contrato actual.

## Decisiones de producto

| Área | Contrato acordado |
| --- | --- |
| Estados y fases | Use Linear sigue los estados canónicos y las fases que define Clowder. El estado identifica al rol activo. Cada tarjeta gestionada conserva exactamente una fase canónica. |
| Jerarquía | Clowder adopta la organización de Use Linear con issues y subtareas nativas. Un resultado que se entrega de forma independiente tiene su propia Feature. Las subtareas representan resultados de alcance acotado con aceptación propia. |
| Responsable y prioridad | Cada tarjeta tiene una persona asignada en Linear y una prioridad nativa explícita. La persona se define en la configuración. Clowder determina el agente activo mediante el estado y sus reglas de traspaso. |
| Contenido y evidencia | Use Linear define qué registra cada tarjeta y cómo cita los documentos y commits. Los artefactos versionados de Clowder contienen la explicación completa. |
| Escritura y cierre | Las mutaciones pasan por el adaptador de Clowder. La entrega completa es el estándar. El usuario autoriza expresamente cualquier entrega parcial. |

## Punto de partida

`feat/linear-compatibility` aporta el puente MCP, el adaptador con escrituras recuperables, el alcance nativo de Linear y las comprobaciones de cierre. La migración de `verify-feature-ui`, `use-playwright` y `use-linear` quedó incorporada en `feat/linear-compatibility` mediante fast-forward desde la rama local de skills. Al comienzo del plan, la guía ya describía las convenciones de las tarjetas. La configuración, el adaptador y los gates aún debían adoptar el contrato nuevo.

El borrador local **Configured tracker user and Type** aborda parte del mismo trabajo: usuario humano, asignación en creación y reconciliación de tarjetas existentes. Su propuesta de `Chore` y las reglas de Jira corresponden a ese trabajo. La reconciliación de Linear reutiliza el contrato de asignación cuando esté aprobado, con una sola fuente de configuración y sin un segundo procedimiento de reasignación.

## 1. Configuración, asignación y estados

- Usar la configuración del proyecto consumidor como fuente del usuario humano de Linear. Guardar su identidad pública y verificar alcance, vigencia y elegibilidad en Doctor. Resolver referencias existentes sin inferir el responsable a partir de la cuenta autenticada.
- Exigir prioridad nativa en cada tarjeta. Usar la prioridad explícita del usuario cuando exista, pedirla para una creación interactiva e inferirla con justificación durante trabajo autónomo. Aplicar la herencia de prioridad y responsable a las subtareas según las convenciones acordadas.
- Conservar el ciclo canónico de Clowder, desde `To Do` hasta `Done`, con `Product Manager`, `Architect`, `Developer`, `Tester` y `Reviewer` como estados de rol. Validar la fase por separado. Mantener la elección de usuario humano independiente de los traspasos del agente activo.
- Para tarjetas existentes, preparar una vista previa de cambios por ID de issue y exigir evidencia de que pertenecen al consumidor. Validar otra vez el estado esperado al aplicar cambios. Preservar asignaciones, prioridades y relaciones existentes salvo los cambios autorizados.

## 2. Jerarquía nativa de Linear

- Permitir Features con y sin subtareas. Mantener el límite de rama, worktree, PRD y evidencia para cada unidad que se pueda entregar de forma independiente.
- Permitir un Bug bajo el issue o la subtarea responsable más específica. Retirar el requisito de crear una Subfeature intermedia para alojar un Bug. Acordar qué tipos adicionales admite cada nivel antes de cambiar el esquema.
- Tratar los milestones como agrupación opcional según la política del proyecto. Cuando corresponda heredar un milestone, validar la relación con el padre y la pertenencia al proyecto.
- Actualizar discovery, creación, reparentado, setup, doctor y cierre para reconocer la misma jerarquía. Mantener validación de procedencia, proyecto, equipo, identidad, un solo padre, ciclos, duplicados y conflictos de estado. Enumerar también descendientes archivados al comprobar el cierre.
- Preparar primero un inventario de tarjetas legadas y una propuesta por ID. Preservar los IDs y vínculos válidos. Someter las reorganizaciones y excepciones al usuario antes de aplicarlas.

## 3. Contenido, evidencia y adaptador

- Mantener títulos breves en inglés y las secciones `Requirements`, `Implementation`, `Non-Code Changes` cuando corresponda y `Documents` para referencias. Usar requisitos observables y conservar el estado de los checklists respaldado por evidencia.
- Resumir en la tarjeta el resultado, su alcance, la evidencia y los pendientes materiales. Vincular los artefactos relevantes de Clowder que poseen el detalle, incluidos PRD, Technical Design, Test Plan, ADRs y evidencia de Developer, Tester o Reviewer. Cada subtarea lleva las referencias de la parte que le corresponde.
- Vincular cada commit relevante a los Resources nativos de la tarjeta que posee su resultado. Usar la primera línea exacta del mensaje y la URL con el hash completo. Deduplicar por repositorio y commit. Distinguir un enlace a un commit local pendiente de publicación de uno verificado en el remoto.
- Verificar qué operaciones de adjuntos y metadatos permite el MCP oficial. Ampliar los esquemas, snapshots y operaciones tipadas del adaptador para responsable, prioridad y Resources. Incluir una lectura posterior que verifique la escritura, y preservar recursos y campos ajenos al cambio.
- Mantener los controles de Clowder para las escrituras, incluidos rol autorizado, estado esperado, intención durable, recibos, bloqueo y recuperación idempotente. El skill prepara el contenido y el rol autorizado solicita el cambio por `tracker-mutate.sh`.

## 4. Entrega completa y excepción parcial

### Antes del merge

- Identificar las tarjetas del alcance por ID y distinguirlas de los vínculos que aportan contexto. Toda tarjeta incluida debe estar implementada, testeada y revisada. Verificar los requisitos, la evidencia independiente, el estado de las tarjetas requeridas, los checks de CI y el head aprobado antes de recomendar la aprobación y el merge.
- Si alguna tarjeta del alcance no puede cumplir esos requisitos y hay un motivo para avanzar, el Orchestrator debe preguntarle al usuario antes de proceder con la entrega parcial. Presentar qué se entrega, qué IDs quedan pendientes, por qué, y cómo afectan la aceptación y el cierre de la Feature.
- Si el usuario acepta, registrar la excepción con los IDs incluidos y aplazados, el motivo y el alcance aprobado del PR. Vincular la decisión con el head revisado, el head final y las evidencias del gate. Revalidar la autorización si cambia el alcance o la revisión aplicable. Las tarjetas incluidas conservan todos los requisitos normales de Testing, Review y CI.
- Reflejar la excepción en el PR, los artefactos versionados y el recibo Ready for Merge. Un vínculo a una tarjeta o una omisión en la descripción del PR no sustituye la decisión del usuario.

### Después del merge

- Verificar el PR mergeado y los cambios efectivos, incluido el contenido integrado cuando hubo squash o rebase. Reconciliar por ID las tarjetas que el PR realmente entregó. Actualizar primero las subtareas y luego su padre, con la autoridad de Clowder y un releído verificable.
- Pasar a `Done` con fase `Complete` solo el trabajo entregado y verificado. Mantener abiertas las tarjetas aplazadas. Una Feature que todavía tiene requisitos pendientes sigue abierta, incluso cuando algunas de sus subtareas ya se cerraron.
- Para una Feature repartida en varios PR, conservar la evidencia de cada entrega. El cierre final del Product Manager comprueba en conjunto los requisitos y descendientes de la Feature, los merges, recibos y aprobaciones que respaldan el resultado completo.
- Si el merge se completó pero falla una actualización de Linear, registrar los IDs pendientes y reintentar la reconciliación con la misma identidad de operación. Verificar antes de emitir un nuevo recibo de éxito.

## 5. Orden de implementación y aceptación

1. Product Manager fija el alcance, revisa el borrador de asignación existente y obtiene las decisiones sobre tipos, profundidad de la jerarquía y política de milestones.
2. Architect diseña la configuración compatible, los cambios del adaptador y el formato versionado para el alcance y las excepciones de merge. Documenta cómo se leen y preservan las configuraciones y los recibos anteriores.
3. Tester define criterios de aceptación para creación y edición de metadatos, cambios de jerarquía, evidencia de tarjeta, entrega completa, entrega parcial y recuperación.
4. Developer implementa primero asignación, prioridad y Resources, luego la jerarquía nativa y finalmente los gates y la reconciliación posmerge. Actualiza los contratos y el skill junto con cada cambio implementado.
5. Tester verifica de forma independiente una Feature sin subtareas, Bugs en el nivel responsable, proyectos con y sin milestone, y un PR completo que acaba en `Done`. Verifica además que un PR parcial sin permiso queda bloqueado, que los pendientes de una excepción autorizada quedan abiertos, y que el cierre posterior funciona cuando hubo varios PR.
6. Reviewer comprueba autoridad, protección de evidencias, compatibilidad, preservación de metadatos y recuperación ante cambios remotos o respuestas ambiguas. Las pruebas de UI, si corresponden, usan `verify-feature-ui` y `use-playwright` bajo `verify-feature`.
7. Completar primero la validación con fixtures y regresiones de Jira. Ejecutar una prueba en un proyecto de Linear expresamente autorizado para pruebas. La adopción en un proyecto real empieza con una vista previa y requiere aprobación antes de cualquier cambio de metadatos o jerarquía.

## Decisiones que requieren definición durante el diseño

- Qué profundidad máxima admite la jerarquía y cómo se representa la unidad de entrega independiente cuando existe una agrupación superior.
- Qué política de milestones se configura por defecto para consumidores nuevos y cómo migran los existentes que hoy los requieren.
- Cómo encaja `Chore` con las unidades de entrega si se aprueba la Feature de tipos configurables.
- Qué operación permite el conector para adjuntar o actualizar Resources nativos y qué se registra como bloqueado si esa operación no está disponible.

## Contratos de referencia

- [Guía de contenido de Use Linear](../../skills/use-linear/SKILL.md).
- [Reglas de tracker y fases canónicas](../../TRACKER_RULES.md).
- [Contrato del adaptador Linear y cierre](../linear-compatibility/LINEAR_ADAPTER.md).
- [Flujo de desarrollo](../../DEVELOPMENT_WORKFLOW.md) y [gates de calidad](../../QUALITY_GATES.md).

## Estado de ejecución

- La Fase 1 obtuvo aceptación independiente en `5264971`. Configuración, persona asignada, prioridad, Resources y reintento histórico verifican el estado esperado antes de escribir. [Evidencia de Testing](TESTER_EVIDENCE.md).
- Las Fases 2 y 3 aplican la jerarquía nativa con milestones según política y verifican el formato breve, los documentos por tarjeta y los commits publicados en Resources. Los fixtures cubren los límites del grafo, las relaciones archivadas, la preservación de metadatos y la evidencia local pendiente de publicación. [Evidencia de Testing](TESTER_EVIDENCE.md).
- La Fase 4 implementa el scope exacto y la aprobación humana ligada al digest y al head. La reconciliación verifica el PR integrado y el comentario publicado antes de cerrar hojas y padres. La verificación histórica acepta únicamente los recibos de la Feature con la tarjeta incluida y prueba su publicación y merge tanto en el gate previo como en la reconciliación. Testing y Review aceptaron las correcciones en `4a55310`. [Evidencia de Testing](TESTER_EVIDENCE.md) y [revisión independiente](REVIEW.md).
- La prueba independiente D4-08 en `b81432b` encadenó dos PR parciales y uno completo con IDs de entrega y heads distintos. La Feature permaneció abierta después de ambos parciales y pasó a `Done` con fase `Complete` tras el tercero. [Evidencia de Testing](TESTER_EVIDENCE.md).
- `CLOWDER_LINEAR_LIVE=0 dev/scripts/validate.sh` pasó sobre el código `4a55310`, con 183 pruebas Node, 24 pruebas Bats locales y la regresión portable de Jira. Se omitieron las 2 pruebas de Linear en vivo. La comprobación de onboarding y Doctor pasó otras 6 pruebas focales después de actualizar las instrucciones de roles y la documentación.
- Para la prueba operativa en Linear hace falta un proyecto descartable autorizado, con su equipo, usuario elegible, estados canónicos y grupos activos de fase y tipo. No se identificó un destino que cumpliera esas condiciones. La adopción sobre tarjetas existentes sigue sujeta a una vista previa y aprobación.
