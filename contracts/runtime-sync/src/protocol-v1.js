'use strict';

const { createHash } = require('node:crypto');

const PROTOCOL = 'soulmine.project-config.v1';
const BUILD_STATE_KIND = 'soulmine.build-state.v1';
const RUNTIME_STATE_KIND = 'soulmine.runtime-state.v1';
const HASH_PATTERN = /^sha256:[0-9a-f]{64}$/;
const MAX_IDENTIFIER_LENGTH = 256;
const MAX_STORAGE_KEY_LENGTH = 512;

const NACK_CODES = Object.freeze({
    PROFILE_MISMATCH: 'profile-mismatch',
    STALE_REVISION: 'stale-revision',
    MUTATION_ID_CONFLICT: 'mutation-id-conflict',
    SNAPSHOT_HASH_MISMATCH: 'snapshot-hash-mismatch',
});

const FORBIDDEN_SERVICE_KEYS = new Set([
    '__release_settings_revision__',
    '__tweakpane_ui_state__',
    '__tweakpane_pane_width__',
]);
const FORBIDDEN_STORAGE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

class ProtocolValidationError extends TypeError {
    constructor(path, message) {
        super(`${path}: ${message}`);
        this.name = 'ProtocolValidationError';
        this.path = path;
    }
}

function fail(path, message) {
    throw new ProtocolValidationError(path, message);
}

function isPlainObject(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        return false;
    }
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function assertPlainObject(value, path) {
    if (!isPlainObject(value)) {
        fail(path, 'ожидался plain object');
    }
}

function assertExactKeys(value, required, optional, path) {
    const allowed = new Set([...required, ...optional]);
    for (const key of Object.keys(value)) {
        if (!allowed.has(key)) {
            fail(`${path}.${key}`, 'неизвестное поле');
        }
    }
    for (const key of required) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) {
            fail(`${path}.${key}`, 'обязательное поле отсутствует');
        }
    }
}

function assertIdentifier(value, path, nullable = false) {
    if (nullable && value === null) {
        return;
    }
    if (
        typeof value !== 'string'
        || value.length === 0
        || value.length > MAX_IDENTIFIER_LENGTH
        || value.trim() !== value
        || /[\u0000-\u001f\u007f]/u.test(value)
    ) {
        fail(path, `ожидалась непустая строка не длиннее ${MAX_IDENTIFIER_LENGTH} символов`);
    }
    assertValidUnicode(value, path);
}

function assertSafeInteger(value, path, minimum = 0) {
    if (!Number.isSafeInteger(value) || value < minimum) {
        fail(path, `ожидалось безопасное целое число >= ${minimum}`);
    }
}

function assertHash(value, path) {
    if (typeof value !== 'string' || !HASH_PATTERN.test(value)) {
        fail(path, 'ожидался SHA-256 в формате sha256:<64 lowercase hex>');
    }
}

function assertValidUnicode(value, path) {
    for (let index = 0; index < value.length; index += 1) {
        const code = value.charCodeAt(index);
        if (code >= 0xd800 && code <= 0xdbff) {
            const next = value.charCodeAt(index + 1);
            if (!(next >= 0xdc00 && next <= 0xdfff)) {
                fail(path, 'строка содержит одиночный high surrogate');
            }
            index += 1;
        } else if (code >= 0xdc00 && code <= 0xdfff) {
            fail(path, 'строка содержит одиночный low surrogate');
        }
    }
}

function canonicalize(value) {
    const active = new Set();

    function encode(current, path) {
        if (current === null) {
            return 'null';
        }

        switch (typeof current) {
            case 'boolean':
                return current ? 'true' : 'false';
            case 'number':
                if (!Number.isFinite(current)) {
                    fail(path, 'NaN и Infinity не входят в JSON');
                }
                return JSON.stringify(current);
            case 'string':
                assertValidUnicode(current, path);
                return JSON.stringify(current);
            case 'object':
                break;
            default:
                fail(path, `тип ${typeof current} не входит в JSON`);
        }

        if (active.has(current)) {
            fail(path, 'циклическая ссылка не входит в JSON');
        }
        active.add(current);

        try {
            if (Array.isArray(current)) {
                const encoded = [];
                for (let index = 0; index < current.length; index += 1) {
                    if (!Object.prototype.hasOwnProperty.call(current, index)) {
                        fail(`${path}[${index}]`, 'разреженный массив не входит в канонический JSON');
                    }
                    encoded.push(encode(current[index], `${path}[${index}]`));
                }
                return `[${encoded.join(',')}]`;
            }

            assertPlainObject(current, path);
            const keys = Object.keys(current).sort();
            const encoded = keys.map((key) => {
                assertValidUnicode(key, `${path}{key}`);
                return `${JSON.stringify(key)}:${encode(current[key], `${path}.${key}`)}`;
            });
            return `{${encoded.join(',')}}`;
        } finally {
            active.delete(current);
        }
    }

    return encode(value, '$');
}

function canonicalHash(value) {
    const digest = createHash('sha256').update(canonicalize(value), 'utf8').digest('hex');
    return `sha256:${digest}`;
}

function canonicalClone(value) {
    return JSON.parse(canonicalize(value));
}

function isForbiddenServiceKey(key) {
    return Array.from(FORBIDDEN_SERVICE_KEYS).some((serviceKey) => (
        key === serviceKey || key.endsWith(`-${serviceKey}`)
    ));
}

function validateStorageKey(key, path = '$.save{key}') {
    if (
        typeof key !== 'string'
        || key.length === 0
        || key.length > MAX_STORAGE_KEY_LENGTH
        || key.startsWith('/')
        || /[\u0000-\u001f\u007f]/u.test(key)
    ) {
        fail(path, `ожидался относительный storage key не длиннее ${MAX_STORAGE_KEY_LENGTH} символов`);
    }
    assertValidUnicode(key, path);
    if (FORBIDDEN_STORAGE_KEYS.has(key)) {
        fail(path, 'prototype-pollution key запрещён');
    }
    if (isForbiddenServiceKey(key)) {
        fail(path, 'framework service key не входит в portable Project Save');
    }
}

function validateProjectSave(save, path = '$.save') {
    assertPlainObject(save, path);
    for (const [key, value] of Object.entries(save)) {
        validateStorageKey(key, `${path}{${JSON.stringify(key)}}`);
        if (typeof value !== 'string') {
            fail(`${path}.${key}`, 'Project Save хранит только raw string');
        }
        assertValidUnicode(value, `${path}.${key}`);
    }
    return save;
}

function normalizeProjectSave(save) {
    validateProjectSave(save);
    return canonicalClone(save);
}

function validateProfile(profile, save, path = '$.profile') {
    assertPlainObject(profile, path);
    const required = [
        'projectId',
        'profileId',
        'baseSaveId',
        'schemaVersion',
        'revision',
        'dirty',
        'snapshotHash',
    ];
    assertExactKeys(profile, required, [], path);
    assertIdentifier(profile.projectId, `${path}.projectId`);
    assertIdentifier(profile.profileId, `${path}.profileId`);
    assertIdentifier(profile.baseSaveId, `${path}.baseSaveId`, true);
    assertSafeInteger(profile.schemaVersion, `${path}.schemaVersion`, 1);
    assertSafeInteger(profile.revision, `${path}.revision`);
    if (typeof profile.dirty !== 'boolean') {
        fail(`${path}.dirty`, 'ожидался boolean');
    }
    assertHash(profile.snapshotHash, `${path}.snapshotHash`);

    if (save !== undefined) {
        validateProjectSave(save, '$.save');
        const actualHash = canonicalHash(save);
        if (profile.snapshotHash !== actualHash) {
            fail(`${path}.snapshotHash`, `не совпадает с Project Save (${actualHash})`);
        }
    }
    return profile;
}

function validateEnvelope(message, type, required, optional = []) {
    assertPlainObject(message, '$');
    assertExactKeys(message, ['protocol', 'type', 'messageId', ...required], optional, '$');
    if (message.protocol !== PROTOCOL) {
        fail('$.protocol', `ожидался ${PROTOCOL}`);
    }
    if (message.type !== type) {
        fail('$.type', `ожидался ${type}`);
    }
    assertIdentifier(message.messageId, '$.messageId');
}

function validateMutationIdentity(message) {
    assertIdentifier(message.mutationId, '$.mutationId');
    assertIdentifier(message.projectId, '$.projectId');
    assertIdentifier(message.profileId, '$.profileId');
    assertSafeInteger(message.baseRevision, '$.baseRevision');
}

function validatePatchOperation(operation, index, seenKeys) {
    const path = `$.operations[${index}]`;
    assertPlainObject(operation, path);
    if (operation.op === 'set') {
        assertExactKeys(operation, ['op', 'key', 'value'], [], path);
        if (typeof operation.value !== 'string') {
            fail(`${path}.value`, 'set хранит только raw string');
        }
        assertValidUnicode(operation.value, `${path}.value`);
    } else if (operation.op === 'remove') {
        assertExactKeys(operation, ['op', 'key'], [], path);
    } else {
        fail(`${path}.op`, 'ожидался set или remove');
    }
    validateStorageKey(operation.key, `${path}.key`);
    if (seenKeys.has(operation.key)) {
        fail(`${path}.key`, 'один ключ нельзя менять дважды в одной атомарной patch');
    }
    seenKeys.add(operation.key);
}

function validateConfigMessage(message) {
    if (!isPlainObject(message) || typeof message.type !== 'string') {
        fail('$', 'ожидалось сообщение протокола с полем type');
    }

    switch (message.type) {
        case 'config.snapshot':
            validateEnvelope(message, message.type, ['profile', 'save']);
            validateProfile(message.profile, message.save);
            return message;
        case 'config.patch': {
            validateEnvelope(message, message.type, [
                'mutationId',
                'projectId',
                'profileId',
                'baseRevision',
                'dirty',
                'operations',
                'nextSnapshotHash',
            ]);
            validateMutationIdentity(message);
            if (typeof message.dirty !== 'boolean') {
                fail('$.dirty', 'ожидался boolean');
            }
            if (!Array.isArray(message.operations) || message.operations.length === 0) {
                fail('$.operations', 'ожидался непустой массив');
            }
            const seenKeys = new Set();
            message.operations.forEach((operation, index) => validatePatchOperation(operation, index, seenKeys));
            assertHash(message.nextSnapshotHash, '$.nextSnapshotHash');
            return message;
        }
        case 'config.replace':
            validateEnvelope(message, message.type, [
                'mutationId',
                'projectId',
                'profileId',
                'baseRevision',
                'baseSaveId',
                'schemaVersion',
                'dirty',
                'save',
                'nextSnapshotHash',
            ]);
            validateMutationIdentity(message);
            assertIdentifier(message.baseSaveId, '$.baseSaveId', true);
            assertSafeInteger(message.schemaVersion, '$.schemaVersion', 1);
            if (typeof message.dirty !== 'boolean') {
                fail('$.dirty', 'ожидался boolean');
            }
            validateProjectSave(message.save);
            assertHash(message.nextSnapshotHash, '$.nextSnapshotHash');
            return message;
        case 'config.ack':
            validateEnvelope(message, message.type, [
                'mutationId',
                'profile',
                'currentProfile',
                'duplicate',
            ]);
            assertIdentifier(message.mutationId, '$.mutationId');
            validateProfile(message.profile);
            validateProfile(message.currentProfile);
            if (typeof message.duplicate !== 'boolean') {
                fail('$.duplicate', 'ожидался boolean');
            }
            return message;
        case 'config.nack':
            validateEnvelope(message, message.type, [
                'mutationId',
                'code',
                'detail',
                'requiresResync',
                'currentProfile',
            ]);
            assertIdentifier(message.mutationId, '$.mutationId');
            if (!Object.values(NACK_CODES).includes(message.code)) {
                fail('$.code', 'неизвестный код отказа');
            }
            if (typeof message.detail !== 'string' || message.detail.length === 0) {
                fail('$.detail', 'ожидалась непустая строка');
            }
            if (typeof message.requiresResync !== 'boolean') {
                fail('$.requiresResync', 'ожидался boolean');
            }
            validateProfile(message.currentProfile);
            return message;
        case 'resync.required':
            validateEnvelope(message, message.type, [
                'projectId',
                'profileId',
                'knownRevision',
                'reason',
            ]);
            assertIdentifier(message.projectId, '$.projectId');
            assertIdentifier(message.profileId, '$.profileId');
            assertSafeInteger(message.knownRevision, '$.knownRevision');
            assertIdentifier(message.reason, '$.reason');
            return message;
        default:
            fail('$.type', `неподдерживаемый тип ${message.type}`);
    }
}

function createConfigState(profile, save) {
    validateProfile(profile, save);
    return {
        profile: canonicalClone(profile),
        save: normalizeProjectSave(save),
        mutationHistory: Object.create(null),
    };
}

function validateConfigState(state) {
    assertPlainObject(state, '$state');
    assertExactKeys(state, ['profile', 'save', 'mutationHistory'], [], '$state');
    validateProfile(state.profile, state.save, '$state.profile');
    assertPlainObject(state.mutationHistory, '$state.mutationHistory');
    return state;
}

function mutationFingerprint(message) {
    const content = { ...message };
    delete content.messageId;
    return canonicalHash(content);
}

function makeAck(message, committedProfile, currentProfile, duplicate) {
    return {
        protocol: PROTOCOL,
        type: 'config.ack',
        messageId: message.messageId,
        mutationId: message.mutationId,
        profile: canonicalClone(committedProfile),
        currentProfile: canonicalClone(currentProfile),
        duplicate,
    };
}

function makeNack(message, code, detail, requiresResync, currentProfile) {
    return {
        protocol: PROTOCOL,
        type: 'config.nack',
        messageId: message.messageId,
        mutationId: message.mutationId,
        code,
        detail,
        requiresResync,
        currentProfile: canonicalClone(currentProfile),
    };
}

function applyPatch(save, operations) {
    const nextSave = normalizeProjectSave(save);
    for (const operation of operations) {
        if (operation.op === 'set') {
            nextSave[operation.key] = operation.value;
        } else {
            delete nextSave[operation.key];
        }
    }
    return normalizeProjectSave(nextSave);
}

function applyConfigMutation(state, message) {
    validateConfigState(state);
    validateConfigMessage(message);
    if (message.type !== 'config.patch' && message.type !== 'config.replace') {
        fail('$.type', 'reducer принимает только config.patch или config.replace');
    }

    if (
        message.projectId !== state.profile.projectId
        || message.profileId !== state.profile.profileId
    ) {
        const response = makeNack(
            message,
            NACK_CODES.PROFILE_MISMATCH,
            'projectId/profileId не совпадают с активным профилем',
            true,
            state.profile,
        );
        return { status: 'rejected', state, response };
    }

    const fingerprint = mutationFingerprint(message);
    const existing = state.mutationHistory[message.mutationId];
    if (existing) {
        if (existing.fingerprint !== fingerprint) {
            const response = makeNack(
                message,
                NACK_CODES.MUTATION_ID_CONFLICT,
                'mutationId уже использован с другим содержимым',
                true,
                state.profile,
            );
            return { status: 'rejected', state, response };
        }
        const response = makeAck(message, existing.committedProfile, state.profile, true);
        return { status: 'duplicate', state, response };
    }

    if (message.baseRevision !== state.profile.revision) {
        const response = makeNack(
            message,
            NACK_CODES.STALE_REVISION,
            `baseRevision ${message.baseRevision} не равен текущей ${state.profile.revision}`,
            true,
            state.profile,
        );
        return { status: 'rejected', state, response };
    }

    const nextSave = message.type === 'config.patch'
        ? applyPatch(state.save, message.operations)
        : normalizeProjectSave(message.save);
    const nextSnapshotHash = canonicalHash(nextSave);
    if (nextSnapshotHash !== message.nextSnapshotHash) {
        const response = makeNack(
            message,
            NACK_CODES.SNAPSHOT_HASH_MISMATCH,
            `получен ${message.nextSnapshotHash}, вычислен ${nextSnapshotHash}`,
            true,
            state.profile,
        );
        return { status: 'rejected', state, response };
    }

    const committedProfile = {
        projectId: state.profile.projectId,
        profileId: state.profile.profileId,
        baseSaveId: message.type === 'config.replace'
            ? message.baseSaveId
            : state.profile.baseSaveId,
        schemaVersion: message.type === 'config.replace'
            ? message.schemaVersion
            : state.profile.schemaVersion,
        revision: state.profile.revision + 1,
        dirty: message.dirty,
        snapshotHash: nextSnapshotHash,
    };
    const nextHistory = Object.assign(Object.create(null), state.mutationHistory);
    nextHistory[message.mutationId] = {
        fingerprint,
        committedProfile: canonicalClone(committedProfile),
    };
    const nextState = {
        profile: canonicalClone(committedProfile),
        save: nextSave,
        mutationHistory: nextHistory,
    };
    const response = makeAck(message, committedProfile, committedProfile, false);
    return { status: 'applied', state: nextState, response };
}

function createSnapshotMessage(state, messageId) {
    validateConfigState(state);
    assertIdentifier(messageId, '$.messageId');
    return {
        protocol: PROTOCOL,
        type: 'config.snapshot',
        messageId,
        profile: canonicalClone(state.profile),
        save: normalizeProjectSave(state.save),
    };
}

function createResyncRequest(profile, messageId, reason) {
    validateProfile(profile);
    assertIdentifier(messageId, '$.messageId');
    assertIdentifier(reason, '$.reason');
    return {
        protocol: PROTOCOL,
        type: 'resync.required',
        messageId,
        projectId: profile.projectId,
        profileId: profile.profileId,
        knownRevision: profile.revision,
        reason,
    };
}

function validateBuildState(state, path = '$') {
    assertPlainObject(state, path);
    assertExactKeys(state, [
        'kind',
        'projectId',
        'targetId',
        'buildRevision',
        'sourceHash',
        'status',
        'artifactId',
        'error',
    ], [], path);
    if (state.kind !== BUILD_STATE_KIND) {
        fail(`${path}.kind`, `ожидался ${BUILD_STATE_KIND}`);
    }
    assertIdentifier(state.projectId, `${path}.projectId`);
    assertIdentifier(state.targetId, `${path}.targetId`);
    assertSafeInteger(state.buildRevision, `${path}.buildRevision`);
    if (state.sourceHash !== null) {
        assertHash(state.sourceHash, `${path}.sourceHash`);
    }
    if (!['idle', 'building', 'succeeded', 'failed'].includes(state.status)) {
        fail(`${path}.status`, 'неизвестный статус build');
    }
    assertIdentifier(state.artifactId, `${path}.artifactId`, true);
    if (state.error !== null && (typeof state.error !== 'string' || state.error.length === 0)) {
        fail(`${path}.error`, 'ожидалась непустая строка или null');
    }
    if (state.status === 'succeeded' && state.artifactId === null) {
        fail(`${path}.artifactId`, 'успешная сборка обязана иметь artifactId');
    }
    if (state.status === 'failed' && state.error === null) {
        fail(`${path}.error`, 'ошибочная сборка обязана иметь error');
    }
    return state;
}

function validateRuntimeState(state, path = '$') {
    assertPlainObject(state, path);
    assertExactKeys(state, [
        'kind',
        'projectId',
        'profileId',
        'schemaVersion',
        'stateRevision',
        'configRevision',
        'build',
        'payload',
        'stateHash',
    ], [], path);
    if (state.kind !== RUNTIME_STATE_KIND) {
        fail(`${path}.kind`, `ожидался ${RUNTIME_STATE_KIND}`);
    }
    assertIdentifier(state.projectId, `${path}.projectId`);
    assertIdentifier(state.profileId, `${path}.profileId`);
    assertSafeInteger(state.schemaVersion, `${path}.schemaVersion`, 1);
    assertSafeInteger(state.stateRevision, `${path}.stateRevision`);
    assertSafeInteger(state.configRevision, `${path}.configRevision`);
    assertPlainObject(state.build, `${path}.build`);
    assertExactKeys(state.build, ['targetId', 'buildRevision', 'artifactId'], [], `${path}.build`);
    assertIdentifier(state.build.targetId, `${path}.build.targetId`);
    assertSafeInteger(state.build.buildRevision, `${path}.build.buildRevision`);
    assertIdentifier(state.build.artifactId, `${path}.build.artifactId`, true);
    assertPlainObject(state.payload, `${path}.payload`);
    assertHash(state.stateHash, `${path}.stateHash`);
    const actualHash = canonicalHash(state.payload);
    if (state.stateHash !== actualHash) {
        fail(`${path}.stateHash`, `не совпадает с runtime payload (${actualHash})`);
    }
    return state;
}

module.exports = {
    BUILD_STATE_KIND,
    NACK_CODES,
    PROTOCOL,
    ProtocolValidationError,
    RUNTIME_STATE_KIND,
    applyConfigMutation,
    canonicalClone,
    canonicalHash,
    canonicalize,
    createConfigState,
    createResyncRequest,
    createSnapshotMessage,
    normalizeProjectSave,
    validateBuildState,
    validateConfigMessage,
    validateConfigState,
    validateProfile,
    validateProjectSave,
    validateRuntimeState,
};
