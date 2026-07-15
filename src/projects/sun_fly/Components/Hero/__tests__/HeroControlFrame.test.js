const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const { Vector3 } = require("three");

require.extensions[".ts"] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const output = ts.transpileModule(source, {
        compilerOptions: {
            esModuleInterop: true,
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2019,
        },
        fileName: filename,
    }).outputText;
    module._compile(output, filename);
};

const {
    composeHorizontalControlIntent,
    writeHorizontalControlAxes,
} = require("../HeroControlFrame.ts");

function close(actual, expected, message) {
    assert.ok(Math.abs(actual - expected) <= 1e-9, message || `${actual} != ${expected}`);
}

function createFrame(sourceForward) {
    const forward = new Vector3();
    const right = new Vector3();
    writeHorizontalControlAxes(sourceForward, forward, right);
    return { forward, right };
}

function compose(frame, options) {
    return composeHorizontalControlIntent(new Vector3(), frame, {
        inputEnabled: true,
        forwardInput: 0,
        sideInput: 0,
        preserveForwardOnSideOnly: false,
        isMoving: false,
        ...options,
    });
}

test("canonical оси горизонтальны, единичны и задают right = (-forward.z, 0, forward.x)", () => {
    const frame = createFrame(new Vector3(3, 7, -4));

    close(frame.forward.length(), 1);
    close(frame.right.length(), 1);
    close(frame.forward.dot(frame.right), 0);
    close(frame.forward.y, 0);
    close(frame.right.y, 0);
    close(frame.right.x, -frame.forward.z);
    close(frame.right.z, frame.forward.x);
});

test("нулевая горизонтальная ось получает стабильный +Z forward и -X right", () => {
    const frame = createFrame(new Vector3(0, 5, 0));

    assert.deepEqual(frame.forward.toArray(), [0, 0, 1]);
    assert.deepEqual(frame.right.toArray(), [-1, 0, 0]);
});

test("D всегда направлен по canonical right, A — против него", () => {
    const headings = [
        new Vector3(0, 0, 1),
        new Vector3(-1, 0, 0),
        new Vector3(2, 0, 3),
    ];

    for (const heading of headings) {
        const frame = createFrame(heading);
        const rightIntent = compose(frame, { sideInput: 1 });
        const leftIntent = compose(frame, { sideInput: -1 });

        close(rightIntent.dot(frame.right), 1);
        close(leftIntent.dot(frame.right), -1);
        close(rightIntent.dot(frame.forward), 0);
        close(leftIntent.dot(frame.forward), 0);
    }
});

test("FREE_ORBIT side-only сохраняет forward только у уже движущегося героя", () => {
    const frame = createFrame(new Vector3(2, 0, 3));
    const movingIntent = compose(frame, {
        sideInput: 1,
        preserveForwardOnSideOnly: true,
        isMoving: true,
    });
    const restingIntent = compose(frame, {
        sideInput: 1,
        preserveForwardOnSideOnly: true,
        isMoving: false,
    });

    close(movingIntent.dot(frame.forward), 1);
    close(movingIntent.dot(frame.right), 1);
    close(restingIntent.dot(frame.forward), 0);
    close(restingIntent.dot(frame.right), 1);
});

test("выключенный input возвращает нулевой intent", () => {
    const frame = createFrame(new Vector3(0, 0, 1));
    const intent = compose(frame, {
        inputEnabled: false,
        forwardInput: 1,
        sideInput: 1,
        preserveForwardOnSideOnly: true,
        isMoving: true,
    });

    assert.deepEqual(intent.toArray(), [0, 0, 0]);
});
