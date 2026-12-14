# Technical Design

| Campo | Valor |
| --- | --- |
| Alcance | Reconciliación de Linear con el contrato de Clowder y `clowder-use-linear`. |
| Rama | `feat/linear-compatibility`. |
| Autoridad | El adaptador de Clowder gobierna las lecturas verificadas, las escrituras, los estados, las fases y el cierre. `clowder-use-linear` gobierna el contenido breve y las referencias. |
| Proveedores | Este diseño cambia Linear. Jira conserva su contrato y sus adaptadores. |
| Primera entrega | Configuración, identidad humana, asignación, prioridad y lectura, adición y verificación de Resources. |

## Alcance y límites

Linear es un proveedor seleccionado por repositorio. El proyecto y el equipo configurados son el alcance nativo. El puente MCP oficial es la única interfaz externa. No se guardan credenciales, tokens, correos ni respuestas completas del proveedor.

El estado de ejecución y la Lifecycle Phase siguen siendo dimensiones distintas. `To Do` es una cola sin dueño activo, los cinco estados de rol identifican al Active Owner y `Done` es terminal. La identidad humana asignada en Linear no representa al agente que ejecuta el estado.

Este diseño no cambia Jira, no decide la ubicación de `Chore`, no crea un servicio de sincronización y no permite que el skill escriba directamente en Linear. Toda mutación pasa por `scripts/tracker-mutate.sh`, el adaptador y su recibo verificable.

## Modelo de dominio reconciliado

### Estado normalizado

El adaptador expone un único estado de issue para las fases posteriores:

```text
LinearIssue {
  id: UUID
  identifier: PublicIssueId
  workType: Feature | Subfeature | Bug
  project: UUID
  team: UUID
  milestone: UUID | null
  parent: UUID | null
  status: CanonicalStatus
  lifecyclePhase: CanonicalLifecyclePhase
  summary: string
  description: string
  labels: UUID[]
  assignee: UUID
  priority: 1 | 2 | 3 | 4
  resources: Resource[]
}

Resource {
  title: string
  url: absolute-http-url
}
```

La prioridad usa los valores nativos de Linear, `1` urgente, `2` alta, `3` normal y `4` baja. `0`, que significa sin prioridad, no es válido para una tarjeta gestionada. `resources` se deduplica por URL y conserva el título exacto que devolvió Linear.

### Configuración

La sección `linear` agrega una única identidad humana pública y políticas explícitas:

```yaml
linear:
  user: 00000000-0000-0000-0000-000000000000
  milestone-policy: optional
  hierarchy:
    max-depth: 3
```

`linear.user` es un UUID, no la identidad de la cuenta autenticada. Doctor pagina `list_users({team, cursor, limit})` hasta el final, busca ese UUID y exige una membresía activa del equipo. Nunca infiere la persona desde la cuenta MCP ni desde el primer resultado de búsqueda. Los cambios de `user` requieren una vista previa de reconciliación.

`milestone-policy` acepta `optional` o `required`. El valor para configuraciones nuevas es `optional`. Una configuración existente que no lo declare conserva el comportamiento legado `required` hasta que una migración explícita elija `optional`. `hierarchy.max-depth` es un límite de seguridad del recorrido, no una relación de producto. El valor inicial `3` preserva la profundidad actualmente probada mientras se prepara una decisión de producto para una profundidad mayor.

La ausencia de `user`, una identidad inactiva o una configuración ambigua producen `needs-migration` en Doctor y bloquean las escrituras nuevas. Doctor informa la corrección requerida sin tocar Linear.

### Assignment, priority y Resources

El seam público del adaptador mantiene una interfaz pequeña:

```text
previewMetadata(issueId, desired, expected) -> MetadataPlan
applyMetadata(plan, actor, evidence) -> VerifiedReceipt
reconcileDelivery(deliveryScope) -> ReconciliationReceipt
```

`desired` contiene `assignee`, `priority` y `resourcesToAdd`. `expected` es la instantánea completa releída antes de planificar. `MetadataPlan` contiene el ID público, los cambios exactos, los campos preservados, el digest de la solicitud y los bloqueos detectados. No expone llamadas MCP al consumidor.

Las reglas de la interfaz son las siguientes:

- En una creación, `assignee` debe ser `linear.user` y `priority` debe ser `1..4`.
- En una tarjeta existente, un assignee distinto o ausente se presenta como cambio explícito por ID. Aplicarlo requiere la fuente configurada, la instantánea esperada y la autoridad del actor que posee la tarjeta.
- La prioridad se pide en modo interactivo. En modo autónomo puede inferirse, pero la solicitud debe registrar `source: inferred` y una justificación observable. El recibo conserva esa decisión.
- La decisión viaja como `priority-decision: {source: explicit|inferred|inherited, reason}` en la solicitud y el recibo. El rol propietario pregunta la prioridad en modo interactivo o declara la inferencia en modo autónomo. Si se elige `inherited`, el adaptador relee el padre inmediato y copia assignee y prioridad, rechazando cualquier divergencia no explícita. La herencia no convierte a la persona en Active Owner.
- Resources usa `save_issue` con `links: [{title, url}]`. El adaptador agrega enlaces, nunca reemplaza la colección completa.
- Antes de agregar, el adaptador relee `attachments` y resuelve su URL con `get_attachment(format: url)` cuando sea necesario. Deduplica por URL. Si la URL ya existe con otro título, informa un conflicto bloqueado, porque el conector no expone una actualización o eliminación segura de enlaces.
- Después de cada adición relee el issue y verifica exactamente el enlace nuevo, conservando los enlaces ajenos. `create_attachment` queda fuera de este diseño porque solo crea archivos y no representa los links de Documents o commits.
- Un commit se registra con su primera línea exacta y su URL completa. Un commit local sin URL remota queda como evidencia pendiente y no se presenta como Resource verificado.

El adaptador usará `assignee` y `priority` en `save_issue`, y `assigneeId`, `priority` y `attachments` en la lectura. Los esquemas de solicitud, estado y recibo deben versionar estos campos sin eliminar la lectura de recibos antiguos.

## Jerarquía nativa de Linear

La jerarquía lógica es un grafo de padres nativos, no una cadena obligatoria de tipos:

```text
Feature
├── Subfeature opcional
│   └── Bug opcional
└── Bug opcional
```

Se permiten subtareas adicionales de `Subfeature` hasta `hierarchy.max-depth`, siempre dentro del mismo proyecto y equipo. Un `Feature` es siempre raíz. Un `Bug` debe estar bajo el issue que posee el defecto, que puede ser un `Feature` o la `Subfeature` más específica. Un `Bug` no tiene hijos de descomposición. Una Feature sin subtareas es válida y puede cerrarse cuando su propio resultado y los gates lo demuestren.

El adaptador valida durante discovery, setup, doctor, creación, reparentado y cierre:

- Un solo padre nativo por issue.
- Identidades únicas, recorrido acíclico y límite de profundidad.
- Proyecto y equipo iguales en todos los descendientes.
- Milestone igual en la rama cuando alguno está definido. Una rama completamente sin milestone es válida bajo `optional`.
- Descendientes archivados incluidos en enumeraciones de cierre.
- No se crean ni se reparentan tarjetas durante un inventario de migración.

El inventario legado produce planes por ID y conserva los IDs y URLs existentes. Una reorganización, un Bug con padre inválido o una excepción de milestone queda en `CLARIFICATION_REQUIRED` para el Orchestrator. No se usa una Subfeature artificial solo para satisfacer una regla del adaptador.

## Autoridad y transacciones

Clowder conserva los controles existentes:

1. La solicitud declara actor, ID de mutación, estado esperado, target, razón, evidencia y siguiente acción.
2. El adaptador valida alcance, identidad, autoridad, fase única, estado canónico y digest antes de escribir.
3. La escritura se hace por MCP mediante `tracker-mutate.sh`, con lock y journal privados.
4. El adaptador escribe la intención durable, ejecuta el cambio mínimo, relee y verifica el target, escribe la finalización y publica un recibo externo.
5. Un timeout, una respuesta ambigua, un conflicto de título o un cambio remoto no produce recibo de éxito. Se reintenta con el mismo ID y digest o se deja el caso para reconciliación.

Las ediciones de assignee, prioridad y Resources son metadatos de la tarjeta, no handoffs de estado. El actor debe ser el dueño del estado actual, con las excepciones administrativas ya existentes para `To Do`, setup y recuperación. El Orchestrator coordina y valida, pero no se convierte en Active Owner.

## Fases de implementación

### Fase 1, configuración y metadatos

Implementar primero el slice que puede entregarse sin decidir la profundidad final:

1. Extender el esquema y el template Linear con `user`, `milestone-policy` y `hierarchy.max-depth`, manteniendo la lectura compatible de configuración existente.
2. Añadir al discovery la verificación paginada de la persona configurada y sus datos mínimos de elegibilidad. No guardar correo ni identidad autenticada.
3. Extender la instantánea normalizada, las solicitudes y los recibos con `assignee`, `priority` y `resources`, permitiendo `milestone: null` en la versión nueva.
4. Hacer que `create` asigne la persona configurada, exija prioridad y agregue Resources iniciales. Hacer que `edit` use el plan de metadatos, preserve campos ajenos y verifique la reread.
5. Añadir la vista previa de reconciliación por ID para tarjetas existentes. La aplicación exige la instantánea esperada y es idempotente.
6. Actualizar la guía Use Linear y los mensajes de Doctor para separar assignee humano, Active Owner y decisión de prioridad.

La aceptación de esta fase no requiere cambios de jerarquía ni un proyecto Linear vivo. Sus fixtures deben cubrir paginación, usuario inactivo, prioridad sin valor, deduplicación de links, título conflictivo, stale snapshot, recuperación y regresiones Jira.

### Fase 2, grafo y milestones opcionales

Actualizar `normalize`, `validateHierarchy`, `searchItems`, setup, recovery y cierre para el grafo nativo descrito arriba. Añadir fixtures de Feature sin hijos, Bug directo bajo Feature, Bug bajo Subfeature, rama sin milestone, rama con milestone y ciclo o scope extranjero. Migrar tarjetas existentes solo mediante un plan aprobado por ID.

### Fase 3, contenido y evidencia

Centralizar la composición breve de Use Linear en `Requirements`, `Implementation`, `Non-Code Changes` y `Documents`. Vincular PRD, Technical Design, Test Plan, ADRs y evidencia versionada en `links`. Adjuntar commits relevantes como Resources nativos, con deduplicación y estado local o remoto explícito. Preservar labels, descripción y Resources no administrados.

### Fase 4, entrega y reconciliación posmerge

Incorporar `DeliveryScope` a la preparación de PR, al recibo Ready for Merge y a la comprobación de cierre:

```text
DeliveryScope {
  mode: complete | partial
  feature: PublicIssueId
  included: PublicIssueId[]
  deferred: PublicIssueId[]
  reviewedCodeHead: SHA1
  finalPullRequestHead: SHA1
  pullRequest: URL
  approval: UserApproval | null
  deliveryId: string
}

UserApproval {
  decision: approved
  approvedBy: string
  approvedAt: ISO8601
  reason: string
}
```

`complete` es el modo predeterminado. Exige que cada tarjeta incluida tenga implementación, pruebas, revisión, CI y evidencia actual al head revisado. `deferred` debe estar vacío.

`partial` queda bloqueado hasta que el Orchestrator solicite y reciba aprobación humana explícita. La aprobación enumera los IDs incluidos y aplazados, la razón, el impacto, el head revisado y el PR exacto. Cambiar código, IDs o head invalida la aprobación. La decisión se registra en el PR, `DELIVERY_SCOPE.json` de la Feature y el recibo Ready for Merge. Un enlace a una tarjeta no sustituye la autorización.

La implementación versiona el contrato como `DELIVERY_SCOPE.json`. `scripts/check-delivery.sh` valida el schema, la cobertura exacta de la Feature y sus descendientes nativos, y la evidencia por tarjeta. En Linear, la lista de descendientes se relee mediante `LinearAdapter` sin filtros de proyecto o equipo que puedan ocultar relaciones. Cuando el scope contiene evidencia histórica y recibe `--repo`, el gate CLI carga la configuración completa y reutiliza `verifyGitHubMergeEvidence` para comprobar el mismo PR mergeado, comentario publicado, head y commit integrado que la reconciliación posmerge. El gate Ready for Merge de cualquier configuración Linear exige un `linear.user` válido y el binding `feature.delivery-scope: DELIVERY_SCOPE.json`; si falta el usuario, el gate queda bloqueado con una migración requerida. Las fases anteriores ignoran ese binding salvo que reciban explícitamente `--delivery-scope`.

Cada tarjeta incluida debe tener `Reviewer` aprobado y CI pasado al `reviewed-code-head`. Una evidencia anterior solo es válida si apunta a un recibo Ready for Merge real, regular, no simbólico, con digest coincidente, resultado `passed`, head revisado, head final del PR y URL del PR. En un recibo histórico con `delivery-scope`, `tracker-id` y `delivery-scope.feature` deben identificar la Feature raíz, el `included` debe contener la tarjeta verificada y `deferred` no puede contenerla. La reconciliación de producción reutiliza `verifyGitHubMergeEvidence` para comprobar repositorio, checks, comentario publicado exacto, merge efectivo, head final y commit integrado. Un recibo legado sin `delivery-scope` se conserva solo para lectura de la Feature raíz y también requiere esa verificación cuando autoriza una tarjeta ya terminal. Para `partial`, `scopeDigest` es obligatorio y debe coincidir sin excepción con el digest del archivo. El registro de `record-approval.sh --approval merge --delivery-scope DELIVERY_SCOPE.json` vincula además el actor con `approvals.merge-owner`; no se acepta un booleano de un agente como aprobación humana.

Después del merge, `reconcileDelivery` verifica el head integrado y reconcilia primero las tarjetas incluidas más específicas y luego los padres. Una transición directa no-Feature a `Done` relee el subárbol nativo antes de escribir, exige que cada descendiente esté incluido en el recibo y en `Done/Complete`, y rechaza descendientes omitidos o aplazados. Solo pasa a `Done` con fase `Complete` lo que el merge y la evidencia prueban. Las tarjetas aplazadas permanecen abiertas y la Feature queda abierta si conserva requisitos. Cada PR de una Feature multi-PR agrega un registro con su `deliveryId`, head y IDs. La Feature se cierra únicamente cuando el conjunto acumulado cubre todos sus requisitos y descendientes, todos los merges están verificados y no quedan pendientes.

Si Linear no acepta la actualización posmerge, el journal conserva `deliveryId`, digest e IDs pendientes. El reintento relee antes de escribir y nunca emite un segundo éxito para una operación incierta.

## Módulos y seams de prueba

- `LinearConfigResolver` valida la configuración y devuelve políticas sin exponer secretos.
- `LinearScopeResolver` descubre proyecto, equipo, estados, grupos, labels, milestones y la persona humana mediante dependencias inyectadas.
- `LinearIssueNormalizer` convierte respuestas MCP en `LinearIssue`, resuelve parent y attachments, y aplica las invariantes de grafo.
- `LinearMetadataPlan` calcula cambios de assignee, priority y Resources sin efectos externos. Es el seam principal de pruebas unitarias.
- `LinearAdapter` ejecuta planes, transacciones, journal, reread y recibos mediante un `callTool` inyectable. Es el seam de contrato y recuperación.
- `DeliveryReconciler` verifica el scope contra el merge y orquesta el cierre por IDs sin conocer detalles MCP.

La prueba usa fixtures de respuestas observadas y un fake `callTool`. Las pruebas de los módulos no llaman `.env`, OAuth, la cuenta del usuario ni servicios reales. La prueba viva, si se autoriza, usa un proyecto descartable, una vista previa y el mismo dispatcher.

## Compatibilidad, migración y rollback

La versión nueva de los esquemas acepta `milestone: null` y exige `assignee`, `priority` y `resources` para nuevas escrituras. La versión anterior permanece legible para recibos y tarjetas históricas. El adaptador acepta solicitudes antiguas solo en modo de lectura o recuperación de una mutación ya iniciada, y no crea nuevos issues sin metadata completa.

La migración se ejecuta en cuatro pasos:

1. Doctor detecta configuración sin `user` o con política implícita y genera una vista previa sin mutar.
2. El usuario fija el UUID humano, la prioridad de cada tarjeta que no la tenga y la política de milestone.
3. El Orchestrator aplica por ID los planes aprobados, sin reparentar ni eliminar Resources.
4. El adaptador verifica cada issue y solo entonces habilita el flujo nuevo.

Un rollback es un revert local de la implementación y una nueva ejecución de regresiones. No elimina links, no deshace asignaciones remotas automáticamente y no cambia Jira. Una migración remota parcialmente aplicada se recupera con el journal y planes inversos explícitos, nunca con un borrado genérico.

## Aceptación

La reconciliación queda lista para la siguiente gate cuando se demuestre lo siguiente:

- La configuración Linear valida un UUID humano activo y la paginación completa, sin inferir identidad.
- Las creaciones tienen assignee configurado, prioridad `1..4`, Resources iniciales y reread verificado.
- Las ediciones de metadata requieren snapshot esperado, son idempotentes, preservan campos ajenos y bloquean conflictos de título.
- Las Features pueden no tener hijos, los Bugs pueden vivir bajo su owning issue, los milestones pueden ser nulos bajo la política opcional y el grafo rechaza ciclos, duplicados, scope extranjero y profundidad excedida.
- Las tarjetas contienen el formato breve de Use Linear y referencias de Documents y commits con URLs verificables.
- Un PR completo se cierra solo con evidencia de todas sus tarjetas. Un PR parcial sin autorización se rechaza, uno autorizado deja los IDs aplazados abiertos y la reconciliación multi-PR no cierra antes de tiempo.
- Las regresiones de Jira y los validadores existentes continúan pasando.

Las únicas decisiones que requieren al usuario antes de las fases posteriores son ampliar `hierarchy.max-depth` más allá del guard inicial, elegir la política de milestones para cada consumidor legado y decidir la ubicación de `Chore`. Jira queda fuera de esta reconciliación y no requiere decisión nueva.
