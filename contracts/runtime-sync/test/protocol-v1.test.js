'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
    BUILD_STATE_KIND,
    NACK_CODES,
    PROTOCOL,
    ProtocolValidationError,
    RUNTIME_STATE_KIND,
    applyConfigMutation,
    canonicalHash,
    canonicalize,
    createConfigState,
    createResyncRequest,
    createSnapshotMessage,
    validateBuildState,
    validateConfigMessage,
    validateProfile,
    validateProjectSave,
    validateRuntimeState,
} = require('../src/protocol-v1');

const PROJECT_ID = 'sun-fly';
const PROFILE_ID = 'main';

function makeProfile(save, overrides = {}) {
    return {
        projectId: PROJECT_ID,
        profileId: PROFILE_ID,
        baseSaveId: 'last',
        schemaVersion: 1,
        revision: 0,
        dirty: false,
        snapshotHash: canonicalHash(save),
        ...overrides,
    };
}

function makePatch(state, overrides = {}) {
    const operations = overrides.operations || [
        { op: 'set', key: 'camera', value: '{"yaw":0.4}' },
    ];
    const nextSave = { ...state.save };
    for (const operation of operations) {
        if (operation.op === 'set') {
            nextSave[operation.key] = operation.value;
        } else {
            delete nextSave[operation.key];
        }
    }
    return {
        protocol: PROTOCOL,
        type: 'config.patch',
        messageId: 'browser:message:1',
        mutationId: 'browser-session-a:mutation:1',
        projectId: state.profile.projectId,
        profileId: state.profile.profileId,
        baseRevision: state.profile.revision,
        dirty: true,
        operations,
        nextSnapshotHash: canonicalHash(nextSave),
        ...overrides,
    };
}

test('JSON schemas читаются, имеют уникальные $id и Draft 2020-12', () => {
    const schemaDirectory = path.join(__dirname, '..', 'schemas');
    const files = fs.readdirSync(schemaDirectory).filter((file) => file.endsWith('.schema.json'));
    assert.deepEqual(files.sort(), [
        'build-state-v1.schema.json',
        'project-config-protocol-v1.schema.json',
        'project-save-v1.schema.json',
        'runtime-state-v1.schema.json',
    ]);
    const ids = new Set();
    for (const file of files) {
        const schema = JSON.parse(fs.readFileSync(path.join(schemaDirectory, file), 'utf8'));
        assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
        assert.equal(typeof schema.$id, 'string');
        assert.equal(ids.has(schema.$id), false);
        ids.add(schema.$id);
    }
});

test('canonicalize сортирует все object keys, но сохраняет порядок array', () => {
    const first = { z: 1, nested: { b: true, a: 'x' }, array: [3, 2, 1] };
    const second = { array: [3, 2, 1], nested: { a: 'x', b: true }, z: 1 };
    assert.equal(canonicalize(first), canonicalize(second));
    assert.equal(canonicalHash(first), canonicalHash(second));
    assert.notEqual(canonicalHash(first), canonicalHash({ ...second, array: [1, 2, 3] }));
    assert.equal(canonicalize({ 10: 'ten', 2: 'two' }), '{"10":"ten","2":"two"}');
    assert.equal(
        canonicalHash({ b: 2, a: 1 }),
        'sha256:43258cff783fe7036d8a43033f830adfc60ec037382473548ac742b888292777',
    );
});

test('canonicalize отклоняет значения вне переносимого JSON', () => {
    assert.throws(() => canonicalize({ value: Number.NaN }), ProtocolValidationError);
    assert.throws(() => canonicalize({ value: undefined }), ProtocolValidationError);
    assert.throws(() => canonicalize([, 1]), ProtocolValidationError);
    assert.throws(() => canonicalize({ value: '\ud800' }), ProtocolValidationError);
    const cyclic = {};
    cyclic.self = cyclic;
    assert.throws(() => canonicalize(cyclic), ProtocolValidationError);
});

test('Project Save является map относительных keys в raw strings', () => {
    const save = { camera: '{"yaw":0}', feature: 'true', count: '42' };
    assert.equal(validateProjectSave(save), save);
    assert.throws(() => validateProjectSave({ camera: { yaw: 0 } }), ProtocolValidationError);
    assert.throws(() => validateProjectSave({ '/absolute': 'x' }), ProtocolValidationError);
    assert.throws(
        () => validateProjectSave({ 'character-bird-__tweakpane_ui_state__': '{}' }),
        ProtocolValidationError,
    );
    assert.throws(
        () => validateProjectSave({ __release_settings_revision__: 'v2' }),
        ProtocolValidationError,
    );
    assert.throws(
        () => validateProjectSave({ 'character-bird-__release_settings_revision__': 'v2' }),
        ProtocolValidationError,
    );
    for (const key of ['__proto__', 'prototype', 'constructor']) {
        const saveWithForbiddenKey = JSON.parse(`{${JSON.stringify(key)}:"x"}`);
        assert.throws(() => validateProjectSave(saveWithForbiddenKey), ProtocolValidationError);
    }
});

test('snapshot связывает profile hash с полным Project Save', () => {
    const save = { world: '{"seed":7}', camera: '{"yaw":0}' };
    const state = createConfigState(makeProfile(save), save);
    const snapshot = createSnapshotMessage(state, 'snapshot:1');
    assert.equal(validateConfigMessage(snapshot), snapshot);
    snapshot.save.camera = '{"yaw":1}';
    assert.throws(() => validateConfigMessage(snapshot), ProtocolValidationError);
});

test('patch применяется атомарно и увеличивает только config revision', () => {
    const save = { world: '{"seed":7}', obsolete: '1' };
    const state = createConfigState(makeProfile(save), save);
    const patch = makePatch(state, {
        operations: [
            { op: 'set', key: 'camera', value: '{"yaw":0.4}' },
            { op: 'remove', key: 'obsolete' },
        ],
    });
    patch.nextSnapshotHash = canonicalHash({ world: '{"seed":7}', camera: '{"yaw":0.4}' });

    const result = applyConfigMutation(state, patch);
    assert.equal(result.status, 'applied');
    assert.equal(result.state.profile.revision, 1);
    assert.equal(result.state.profile.dirty, true);
    assert.equal(result.state.profile.baseSaveId, 'last');
    assert.deepEqual(result.state.save, {
        camera: '{"yaw":0.4}',
        world: '{"seed":7}',
    });
    assert.equal(state.profile.revision, 0);
    assert.deepEqual(state.save, save);
    assert.equal('buildRevision' in result.state.profile, false);
    assert.equal(result.response.type, 'config.ack');
    assert.equal(result.response.duplicate, false);
    assert.equal(validateConfigMessage(result.response), result.response);
});

test('stale baseRevision отклоняется без частичной мутации', () => {
    const save = { world: '{}' };
    const state = createConfigState(makeProfile(save, { revision: 5 }), save);
    const patch = makePatch(state, { baseRevision: 4 });
    const result = applyConfigMutation(state, patch);

    assert.equal(result.status, 'rejected');
    assert.equal(result.response.code, NACK_CODES.STALE_REVISION);
    assert.equal(result.response.requiresResync, true);
    assert.equal(result.state, state);
    assert.equal(state.profile.revision, 5);
    assert.deepEqual(state.save, save);
    assert.equal(validateConfigMessage(result.response), result.response);
});

test('retransmit одного mutationId идемпотентен даже после следующего commit', () => {
    const save = { world: '{}' };
    const initial = createConfigState(makeProfile(save), save);
    const firstMessage = makePatch(initial);
    const first = applyConfigMutation(initial, firstMessage);
    const secondMessage = makePatch(first.state, {
        messageId: 'browser:message:2',
        mutationId: 'browser-session-a:mutation:2',
        operations: [{ op: 'set', key: 'cloud', value: 'true' }],
    });
    const second = applyConfigMutation(first.state, secondMessage);

    const retry = applyConfigMutation(second.state, {
        ...firstMessage,
        messageId: 'browser:message:retry',
    });
    assert.equal(retry.status, 'duplicate');
    assert.equal(retry.state, second.state);
    assert.equal(retry.response.duplicate, true);
    assert.equal(retry.response.profile.revision, 1);
    assert.equal(retry.response.currentProfile.revision, 2);
    assert.equal(validateConfigMessage(retry.response), retry.response);
});

test('повтор mutationId с другим содержимым отклоняется как conflict', () => {
    const save = { world: '{}' };
    const initial = createConfigState(makeProfile(save), save);
    const message = makePatch(initial);
    const applied = applyConfigMutation(initial, message);
    const conflict = makePatch(applied.state, {
        messageId: 'browser:message:conflict',
        mutationId: message.mutationId,
        operations: [{ op: 'set', key: 'camera', value: '{"yaw":9}' }],
    });
    const result = applyConfigMutation(applied.state, conflict);

    assert.equal(result.status, 'rejected');
    assert.equal(result.response.code, NACK_CODES.MUTATION_ID_CONFLICT);
    assert.equal(result.state, applied.state);
    assert.equal(result.state.profile.revision, 1);
    assert.equal(validateConfigMessage(result.response), result.response);
});

test('неверный nextSnapshotHash оставляет last-good config', () => {
    const save = { world: '{}' };
    const state = createConfigState(makeProfile(save), save);
    const patch = makePatch(state, {
        nextSnapshotHash: canonicalHash({ definitely: 'wrong' }),
    });
    const result = applyConfigMutation(state, patch);

    assert.equal(result.status, 'rejected');
    assert.equal(result.response.code, NACK_CODES.SNAPSHOT_HASH_MISMATCH);
    assert.equal(result.state, state);
    assert.deepEqual(result.state.save, save);
    assert.equal(validateConfigMessage(result.response), result.response);
});

test('replace переключает save одной транзакцией и обновляет schema/baseSave', () => {
    const save = { world: '{"seed":7}' };
    const state = createConfigState(makeProfile(save), save);
    const variant = { world: '{"seed":11}', cloud: '{"quality":0.5}' };
    const message = {
        protocol: PROTOCOL,
        type: 'config.replace',
        messageId: 'browser:replace:1',
        mutationId: 'browser-session-a:replace:1',
        projectId: PROJECT_ID,
        profileId: PROFILE_ID,
        baseRevision: 0,
        baseSaveId: 'variant',
        schemaVersion: 2,
        dirty: false,
        save: variant,
        nextSnapshotHash: canonicalHash(variant),
    };
    const result = applyConfigMutation(state, message);

    assert.equal(result.status, 'applied');
    assert.equal(result.state.profile.revision, 1);
    assert.equal(result.state.profile.baseSaveId, 'variant');
    assert.equal(result.state.profile.schemaVersion, 2);
    assert.equal(result.state.profile.dirty, false);
    assert.deepEqual(result.state.save, {
        cloud: '{"quality":0.5}',
        world: '{"seed":11}',
    });
});

test('profile не допускает buildRevision и resync переносит только известную config revision', () => {
    const save = { world: '{}' };
    const profile = makeProfile(save, { revision: 7 });
    assert.throws(() => validateProfile({ ...profile, buildRevision: 3 }), ProtocolValidationError);
    const request = createResyncRequest(profile, 'resync:1', 'revision-gap');
    assert.equal(validateConfigMessage(request), request);
    assert.equal(request.knownRevision, 7);
    assert.equal('buildRevision' in request, false);
});

test('Build State имеет отдельную revision line', () => {
    const build = {
        kind: BUILD_STATE_KIND,
        projectId: PROJECT_ID,
        targetId: 'sun-fly-native',
        buildRevision: 12,
        sourceHash: canonicalHash({ files: ['a.cpp'] }),
        status: 'succeeded',
        artifactId: 'sunfly-scene-12',
        error: null,
    };
    assert.equal(validateBuildState(build), build);
    assert.throws(
        () => validateBuildState({ ...build, status: 'failed', error: null }),
        ProtocolValidationError,
    );
});

test('Runtime State отделён от Project Save и проверяет собственный payload hash', () => {
    const payload = {
        hero: { position: [0, 4, 10], velocity: [0, 0, 1] },
        world: { cell: [2, 0, -4] },
    };
    const runtime = {
        kind: RUNTIME_STATE_KIND,
        projectId: PROJECT_ID,
        profileId: PROFILE_ID,
        schemaVersion: 1,
        stateRevision: 3,
        configRevision: 8,
        build: {
            targetId: 'sun-fly-native',
            buildRevision: 12,
            artifactId: 'sunfly-scene-12',
        },
        payload,
        stateHash: canonicalHash(payload),
    };
    assert.equal(validateRuntimeState(runtime), runtime);
    assert.throws(() => validateProjectSave(runtime), ProtocolValidationError);
    assert.throws(
        () => validateRuntimeState({ ...runtime, stateHash: canonicalHash({ wrong: true }) }),
        ProtocolValidationError,
    );
});
