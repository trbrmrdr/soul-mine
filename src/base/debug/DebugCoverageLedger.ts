import type {
    DebugCoverageLedger,
    DebugCoverageStatus,
    DebugGizmoSetMeta,
} from "./DebugGizmoContracts";

export type DebugCoverageAuditIssueCode =
    | "owner_mismatch"
    | "duplicate_field"
    | "duplicate_datum"
    | "missing_field"
    | "missing_consumer"
    | "missing_datum"
    | "unknown_datum"
    | "invalid_backend"
    | "unexpected_runtime_reference"
    | "uncovered_datum";

export type DebugCoverageAuditIssue = {
    readonly code: DebugCoverageAuditIssueCode;
    readonly field: string | null;
    readonly datum: string | null;
    readonly message: string;
};

export type DebugCoverageAuditOptions = {
    /** Полный список config/runtime fields, которые owner обязан классифицировать. */
    readonly expectedFields?: readonly string[];
    /** По умолчанию каждый meta.key должен иметь хотя бы одну строку ledger. */
    readonly requireEveryDatum?: boolean;
};

export type DebugCoverageAuditResult = {
    readonly valid: boolean;
    readonly issues: readonly DebugCoverageAuditIssue[];
};

function needsRuntimeReferences(status: DebugCoverageStatus) {
    return status === "active" || status === "dependent";
}

/**
 * Dev/test-only аудит статической metadata. Функция не вызывается из update или
 * render loop и поэтому может создавать Set/массив диагностических ошибок.
 */
export function auditDebugCoverageLedger(
    ledger: DebugCoverageLedger,
    setMeta: DebugGizmoSetMeta,
    options: DebugCoverageAuditOptions = {},
): DebugCoverageAuditResult {
    const issues: DebugCoverageAuditIssue[] = [];
    const add = (
        code: DebugCoverageAuditIssueCode,
        message: string,
        field: string | null = null,
        datum: string | null = null,
    ) => issues.push({ code, field, datum, message });

    if (ledger.ownerId !== setMeta.ownerId) {
        add(
            "owner_mismatch",
            `Ledger owner '${ledger.ownerId}' не совпадает с metadata owner '${setMeta.ownerId}'`,
        );
    }

    const metaKeys = new Set<string>();
    const duplicateMetaKeys = new Set<string>();
    for (let i = 0; i < setMeta.items.length; i++) {
        const key = setMeta.items[i].key;
        if (metaKeys.has(key)) duplicateMetaKeys.add(key);
        metaKeys.add(key);
    }
    duplicateMetaKeys.forEach((key) => add(
        "duplicate_datum",
        `Metadata содержит повторный datum key '${key}'`,
        null,
        key,
    ));

    const fields = new Set<string>();
    const coveredDatums = new Set<string>();
    for (let i = 0; i < ledger.entries.length; i++) {
        const entry = ledger.entries[i];
        const field = entry.field.trim();
        if (fields.has(field)) {
            add("duplicate_field", `Ledger содержит повторное поле '${field}'`, field, entry.datum);
        }
        fields.add(field);

        if (needsRuntimeReferences(entry.status)) {
            if (!entry.consumer || entry.consumer.trim().length === 0) {
                add("missing_consumer", `Полю '${field}' нужен runtime consumer`, field, entry.datum);
            }
            const datumBackend = entry.backend === "gizmo"
                || entry.backend === "map"
                || entry.backend === "dense";
            if (entry.backend === "none") {
                add(
                    "invalid_backend",
                    `Рабочее поле '${field}' не может иметь backend 'none'`,
                    field,
                    entry.datum,
                );
            }
            if (datumBackend && (!entry.datum || entry.datum.trim().length === 0)) {
                add("missing_datum", `Полю '${field}' нужен debug datum`, field, null);
            }
        } else if (entry.consumer !== null || entry.datum !== null || entry.backend !== "none") {
            add(
                "unexpected_runtime_reference",
                `Статус '${entry.status}' у '${field}' не может ссылаться на runtime/debug`,
                field,
                entry.datum,
            );
        }

        if (entry.datum) {
            const belongsToMeta = entry.backend === "gizmo"
                || entry.backend === "map"
                || entry.backend === "dense";
            if (belongsToMeta) coveredDatums.add(entry.datum);
            if (belongsToMeta && !metaKeys.has(entry.datum)) {
                add(
                    "unknown_datum",
                    `Поле '${field}' ссылается на неизвестный datum '${entry.datum}'`,
                    field,
                    entry.datum,
                );
            }
        }
    }

    const expectedFields = options.expectedFields ?? [];
    for (let i = 0; i < expectedFields.length; i++) {
        const field = expectedFields[i];
        if (!fields.has(field)) {
            add("missing_field", `Поле '${field}' отсутствует в coverage ledger`, field);
        }
    }

    if (options.requireEveryDatum !== false) {
        metaKeys.forEach((key) => {
            if (!coveredDatums.has(key)) {
                add("uncovered_datum", `Datum '${key}' не связан ни с одной строкой ledger`, null, key);
            }
        });
    }

    return { valid: issues.length === 0, issues };
}
