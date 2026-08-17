#!/usr/bin/env node
'use strict';

const { stopRecordedInstance } = require('./single-instance.cjs');
const { DEV_CONTROL_MANIFEST } = require('./manifest.cjs');
const TITLE = `${DEV_CONTROL_MANIFEST.title} Dev Control`;

stopRecordedInstance('manual stop')
    .then((result) => {
        if (result.stopped) console.log(`${TITLE} остановлен (PID ${result.pid}).`);
        else console.log(`${TITLE} не запущен.`);
    })
    .catch((error) => {
        console.error(`${TITLE} не остановлен: ${error.message || error}`);
        process.exitCode = 1;
    });
