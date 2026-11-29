# Auditoría técnica — Skill Token Tracker

Fecha: 29 de noviembre de 2026.

## Resultado

12 bugs confirmados y corregidos mediante Red → Green. Severidades: 6 High y 6 Medium; ningún Critical o Low confirmado. No quedan bugs confirmados sin corrección dentro de los casos reproducidos. Hay tres escenarios pendientes de investigación/validación, descritos al final; no se contabilizan como bugs confirmados.

Estado inicial: 167 pruebas en 23 archivos, todas satisfactorias. Estado final verificado: 195 pruebas en 25 archivos, todas satisfactorias. `npm run typecheck` y `git diff --check` también finalizaron correctamente.

Todas las pruebas de regresión que sustentan una corrección se ejecutaron y fallaron por el comportamiento descrito **antes** de cambiar el código de producción correspondiente. No se eliminaron pruebas ni se redujeron sus expectativas para ocultar errores. Las expectativas de versión de esquema y parser se actualizaron por sus cambios explícitos de versión.

## Alcance y método

Se revisaron la lectura incremental JSONL, cursores, cola de importación, adaptación de Claude Code, merge/deduplicación por mensaje, construcción de sesiones, segmentación de tareas y pasos, atribución causal, resolución de subagentes y forks, persistencia normalizada y derivada, reconciliación, comparación `/usage` y consultas de detalle. Se ejecutaron fixtures del adaptador real, casos sintéticos y pruebas con SQLite temporal.

La auditoría no ejecutó importaciones sobre la base de datos del usuario ni modificó registros originales de Claude Code. No cambió el diseño visual, agregó dependencias o realizó commits. El árbol inicialmente contenía cambios del usuario; después de su mensaje indicando que ya no había cambios pendientes, `git status --short` confirmó un árbol limpio antes de continuar las modificaciones.

## Hallazgos High

### B01 — Una reconstrucción fallida no se reintentaba

- **Bug description:** los registros y el cursor podían quedar importados, pero la sesión derivada quedaba ausente o desactualizada permanentemente si `buildSession` fallaba. Un escaneo posterior omitía el archivo sin cambios.
- **Severity:** High.
- **Root cause:** las sesiones afectadas existían únicamente en un Set en memoria; avanzar el cursor no conservaba la necesidad de reconstruirlas.
- **Affected files:** `src/collection/ingest-service.ts`, `src/persistence/db.ts`.
- **Regression test:** `tests/collection/ingest.test.ts` → `retries a failed derived build after service restart without rereading the transcript`.
- **Red result:** se esperaban 1 sesión reconstruida y 5 tokens de salida tras recrear el servicio; se reconstruyeron 0 sesiones.
- **Green result:** el mismo test pasa; recupera la sesión sin releer líneas.
- **Applied fix:** migración 2 con `pending_session_builds`; los marcadores se persisten junto con los registros y el cursor, se consultan en cada ejecución y se eliminan después de una reconstrucción exitosa. La migración agenda también las sesiones previamente importadas.

### B02 — Fallar la resolución de forks publicaba totales sin descontar herencia

- **Bug description:** al fallar `resolveForks`, se construían sesiones con relaciones vacías y se contaban nuevamente los mensajes heredados.
- **Severity:** High.
- **Root cause:** el catch sustituía un fallo de resolución por `relations = []`, que significa ausencia de forks.
- **Affected files:** `src/collection/ingest-service.ts`.
- **Regression test:** `tests/collection/ingest.test.ts` → `does not publish unadjusted fork totals when fork resolution fails and retries later`.
- **Red result:** se publicó el hijo con 7 tokens de salida durante el fallo, aunque 5 pertenecían al padre.
- **Green result:** el test pasa: no publica la nueva sesión durante el fallo; al reintentar tras recrear el servicio, publica 2 tokens propios.
- **Applied fix:** detener la reconstrucción cuando falla la resolución y conservar las sesiones pendientes para el siguiente intento.

### B03 — Las relecturas completas conservaban solicitudes eliminadas y valores antiguos

- **Bug description:** reemplazar o vaciar un archivo, o cambiar su parser, conservaba solicitudes que ya no existían. Tampoco era posible reducir un contador corregido.
- **Severity:** High.
- **Root cause:** una relectura completa reiniciaba el cursor y limpiaba errores, pero hacía upserts contra los registros anteriores; el merge por máximo mantenía el consumo antiguo.
- **Affected files:** `src/collection/ingest-service.ts`, `src/persistence/records-repo.ts`.
- **Regression tests:** `tests/collection/ingest.test.ts` → `full reparse consistency` (3 casos).
- **Red result:** una corrección de 90 a 3 seguía mostrando 90 y retenía otra solicitud de 80; vaciar un archivo mantenía 9; un parser actualizado mantenía 9 en lugar de 3.
- **Green result:** los tres tests pasan con 3, 0 y 3 respectivamente; otra sesión conserva sus 7 tokens.
- **Applied fix:** invalidar los registros anteriores del archivo y aplicar la sustitución completa en una transacción, incluyendo cursor, errores y marcadores de reconstrucción. Conservar la versión anterior hasta que la sustitución pueda confirmarse y marcar vecinos de forks antes de eliminar enlaces. Un test adicional comprueba rollback y reintento ante un fallo en un lote posterior.

### B04 — Se ignoraban archivos reescritos con el mismo tamaño

- **Bug description:** cambiar el contenido manteniendo tamaño e inode no se importaba, aunque cambiara el mtime.
- **Severity:** High.
- **Root cause:** una segunda condición de skip consideraba suficientes tamaño y offset, ignorando el mtime diferente.
- **Affected files:** `src/collection/file-cursor.ts`.
- **Regression tests:** `tests/collection/file-cursor.test.ts` → `reparses a same-size rewrite instead of skipping the changed contents`; `tests/collection/ingest.test.ts` → `imports rewritten complete lines when size and inode are unchanged`.
- **Red result:** devolvía `skip` y procesaba 0 líneas.
- **Green result:** ambos tests pasan; devuelve relectura desde 0 y actualiza 9 a 3.
- **Applied fix:** identificar la reescritura con razón `rewritten` cuando el tamaño permanece y cambia el mtime.

### B05 — La reconciliación inflaba tokens al cambiar el desglose de caché

- **Bug description:** diferencias equivalentes entre escrituras de caché de 5 minutos y 1 hora inflaban el consumo auxiliar y los totales ajustados de forks.
- **Severity:** High.
- **Root cause:** la consistencia se verificaba con el total de escrituras de caché, pero la resta se truncaba a cero por cada TTL por separado; se eliminaba una parte negativa sin compensar la positiva.
- **Affected files:** `src/core/attribution/reconciliation.ts`.
- **Regression tests:** `tests/core/reconciliation.test.ts` → `cache write reconciliation across TTL representations` (2 casos).
- **Red result:** una diferencia agregada de 20 tokens producía 120, tanto en auxiliares como en el reporte ajustado de un fork.
- **Green result:** ambos tests pasan con 20; el fork no genera auxiliares inexistentes.
- **Applied fix:** conservar la diferencia agregada de caché antes de obtener componentes no negativos. No se cambia el uso original de las solicitudes.

### B06 — Un recálculo incremental omitía ancestros transitivos de forks

- **Bug description:** al actualizar C en una familia A ↔ B ↔ C, si C ya no compartía mensajes directamente con A, la resolución recibía solamente B y C.
- **Severity:** High.
- **Root cause:** se consultaban sesiones vecinas una sola vez, sin recorrer el componente conectado completo.
- **Affected files:** `src/collection/ingest-service.ts`.
- **Regression test:** `tests/collection/ingest.test.ts` → `resolves the complete connected fork family during an incremental import`.
- **Red result:** la resolución recibió `['b', 'c']` en lugar de `['a', 'b', 'c']`.
- **Green result:** el mismo test pasa con los tres miembros.
- **Applied fix:** expandir el conjunto de sesiones hasta incluir todos los vecinos transitivos antes de resolver las relaciones.

## Hallazgos Medium

### B07 — Un escaneo completo no recuperaba metadatos tardíos de subagentes

- **Bug description:** si el sidecar aparecía después de importar el JSONL y su evento de watcher se perdía, los escaneos periódicos no recuperaban el vínculo del subagente.
- **Severity:** Medium.
- **Root cause:** al omitir un JSONL sin cambios, el sidecar solo se leía cuando se solicitaba explícitamente por un evento de metadatos.
- **Affected files:** `src/collection/ingest-service.ts`.
- **Regression test:** `tests/collection/ingest.test.ts` → `reads a late sidecar on a full scan even when the transcript is unchanged`.
- **Red result:** 0 filas en `agent_runs` después del escaneo de recuperación.
- **Green result:** el mismo test pasa con 1 fila y una reconstrucción.
- **Applied fix:** consultar sidecars también al omitir transcripts sin cambios; comparar con el estado almacenado para evitar reconstrucciones innecesarias cuando no hay novedades.

### B08 — Marcadores de una skill ocultaban pasos sin marcador de otra

- **Bug description:** si dos skills declaraban `a` y `b`, ejecutar `outer:a` e `inner:b` ocultaba los pasos sin marcador de ambas y presentaba una precisión incorrecta.
- **Severity:** Medium.
- **Root cause:** la presencia de marcadores se comprobaba en un Set global de IDs sin la identidad de la skill.
- **Affected files:** `src/core/segmentation/steps.ts`.
- **Regression test:** `tests/core/steps.test.ts` → `does not hide an unmarked step because another skill used the same marker`.
- **Red result:** devolvía una lista vacía de pasos sin marcador, en lugar de `outer:b` e `inner:a`.
- **Green result:** el test pasa; identifica ambos pasos y asigna precisión estimada al vecino correspondiente.
- **Applied fix:** comprobar presencia mediante skill y step ID, manteniendo la equivalencia de nombres con prefijo que ya utiliza el proyecto.

### B09 — Una atribución explícita usaba la definición de otra skill

- **Bug description:** una solicitud atribuida a una skill cuya definición no estaba cargada recibía nombres y declaraciones de una skill diferente.
- **Severity:** Medium.
- **Root cause:** `definitionFor` recurría a cualquier definición disponible cuando no encontraba coincidencia, incluso con un nombre explícito.
- **Affected files:** `src/core/segmentation/steps.ts`.
- **Regression test:** `tests/core/steps.test.ts` → `does not use a different skill definition to label an explicitly attributed request`.
- **Red result:** devolvía `Step a` desde la definición ajena en lugar del ID `a`.
- **Green result:** el mismo test pasa y no marca el paso como no declarado por una definición ajena.
- **Applied fix:** limitar la búsqueda a definiciones coincidentes cuando se conoce la skill.

### B10 — Eventos de subagentes contaminaban el hilo principal

- **Bug description:** duraciones, compactaciones y errores de subagentes se convertían en eventos de sesión sin identidad del agente; podían sumar duración, alterar estado y reiniciar la atribución causal del hilo principal.
- **Severity:** Medium.
- **Root cause:** el adaptador descartaba la identidad del agente al emitir estos eventos, mientras el core los trataba como eventos principales.
- **Affected files:** `src/providers/claude-code/parse-line.ts`, `src/providers/claude-code/adapter.ts`.
- **Regression tests:** `tests/providers/parse-line.test.ts` → `subagent event isolation` (4 casos; cubren archivos separados y eventos inline).
- **Red result:** las cuatro pruebas recibían eventos principales para registros de subagentes.
- **Green result:** las cuatro pasan; se conservan las solicitudes reales de subagentes para contar sus tokens.
- **Applied fix:** excluir eventos de ciclo de vida de subagentes del canal de eventos principales, incluyendo errores sintéticos; parser versión 2 para releer archivos disponibles con las nuevas reglas.

### B11 — `/usage` aceptaba contadores inválidos como datos verificables

- **Bug description:** valores negativos, strings y null se convertían silenciosamente en cero; valores fraccionarios se aceptaban como tokens.
- **Severity:** Medium.
- **Root cause:** `count` normalizaba entradas inválidas en lugar de rechazar el resultado de verificación.
- **Affected files:** `src/verification/claude-usage.ts`.
- **Regression test:** `tests/verification/claude-usage.test.ts` → `rejects an invalid counter (%s) instead of silently changing its value` (4 valores).
- **Red result:** ninguno de los cuatro valores provocaba un error.
- **Green result:** los cuatro casos pasan y rechazan el resultado; los contadores válidos conservan su valor.
- **Applied fix:** exigir enteros seguros no negativos para campos presentes; mantener cero para campos opcionales ausentes.

### B12 — Verify Usage mezclaba snapshots cuando terminaba un sync durante la espera

- **Bug description:** una comparación podía mostrar un `mismatch` falso al combinar el transcript anterior con un reporte importado mientras esperaba al CLI.
- **Severity:** Medium.
- **Root cause:** la reconciliación del tracker se leía antes del await y el último reporte se consultaba después.
- **Affected files:** `src/services/usage-verification.ts`.
- **Regression test:** `tests/services/usage-verification.test.ts` → `compares the report and transcript from the same snapshot when a sync completes during /usage`.
- **Red result:** devolvía `mismatch` aunque la copia del CLI y el snapshot inicial coincidían.
- **Green result:** el mismo test pasa con `match`, input 10 en las tres columnas.
- **Applied fix:** capturar reporte y transcript del tracker antes de ceder la ejecución al CLI.

## Comprobaciones adicionales

Además de los casos Red/Green, se comprobó:

- Cola compartida: tres importaciones superpuestas procesan las 3 líneas una sola vez y conservan 2 solicitudes deduplicadas con 11 tokens de salida.
- Rollback completo de una sustitución cuando falla un lote posterior; el cursor y los datos anteriores sobreviven y el siguiente intento funciona.
- Migración desde esquema 1: conserva los registros, agenda las sesiones y es idempotente.
- `/usage`: argumentos locales exactos, copias temporales del transcript y subagentes, eliminación de credenciales del entorno, limpieza temporal y preservación de los archivos de origen. Este test simula el proceso del CLI; no constituye una ejecución del CLI real.
- Fixtures existentes: deduplicación de bloques, iterations, Unicode/offsets JSONL, líneas incompletas, sesiones reanudadas, forks, subagentes anidados y conservación de datos de archivos ausentes.

Comandos finales: `npm test`, `npm run typecheck`, `git diff --check`.

## Pendientes de investigación y límites

1. **Verificación en vivo de `/usage` con sesiones activas.** Los tests aíslan las carreras dentro del proceso y validan el contrato y las copias. No se ejecutó Claude Code real ni se reprodujo de forma fiable una escritura externa durante la copia. La copia del filesystem y el snapshot de SQLite todavía no forman una transacción conjunta. No se aplicó una corrección especulativa a ese escenario.
2. **Herencia de transcripts de subagentes en forks reales.** Se cubren subagentes normales y anidados, forks de mensajes principales y sus fixtures. Falta un fixture real que confirme si distintas versiones del CLI copian/reutilizan directorios de agentes al bifurcar; no se cambió la propiedad de esos tokens por suposición.
3. **Una sesión con varios archivos principales y procedencia ambigua.** El esquema conserva una sola fila de metadatos por sesión y no guarda archivo de origen en `requests_sent`. La invalidación completa utiliza sesión/agente para esas tablas. No se estableció un fixture real fiable de la misma sesión repartida entre varios archivos principales; ese caso requiere investigar procedencia antes de prometer una invalidación exacta. La corrección de relectura se valida para el formato estándar de un archivo principal por sesión y sus archivos de subagentes.

La relectura completa acumula registros normalizados en memoria antes del reemplazo atómico; la importación habitual por append mantiene sus transacciones por lotes. No se realizó un benchmark de transcripts excepcionalmente grandes. Los archivos desaparecidos se conservan y no pueden beneficiarse de un cambio de parser hasta que vuelvan a estar disponibles.

Los resultados describen los casos auditados y reproducidos; no garantizan ausencia de todo bug posible.
