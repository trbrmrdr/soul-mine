const fs = require("fs");
const path = require("path");

class DevControlLogStore {
    constructor(directory, maxEntriesPerTarget = 1200) {
        this.directory = directory;
        this.maxEntriesPerTarget = maxEntriesPerTarget;
        this.entryCounts = new Map();
        fs.mkdirSync(this.directory, { recursive: true });
    }

    fileFor(targetId) {
        if (!/^[a-z0-9][a-z0-9-]*$/i.test(targetId)) throw new Error(`Недопустимый id журнала: ${targetId}`);
        return path.join(this.directory, `${targetId}.ndjson`);
    }

    load(targetId) {
        const file = this.fileFor(targetId);
        let source = "";
        try {
            source = fs.readFileSync(file, "utf8");
        } catch (error) {
            if (error.code === "ENOENT") {
                this.entryCounts.set(targetId, 0);
                return [];
            }
            throw error;
        }

        const entries = [];
        for (const line of source.split("\n")) {
            if (!line.trim()) continue;
            try {
                const entry = JSON.parse(line);
                if (Number.isFinite(entry.at) && typeof entry.stream === "string" && typeof entry.line === "string") entries.push(entry);
            } catch {
                // Повреждённая строка не должна блокировать запуск контроллера.
            }
        }

        const compacted = entries.slice(-this.maxEntriesPerTarget);
        if (compacted.length !== entries.length || source.split("\n").filter(Boolean).length !== entries.length) {
            this.writeAll(file, compacted);
        }
        this.entryCounts.set(targetId, compacted.length);
        return compacted;
    }

    append(targetId, entry) {
        fs.appendFileSync(this.fileFor(targetId), `${JSON.stringify(entry)}\n`, "utf8");
        const count = (this.entryCounts.get(targetId) || 0) + 1;
        this.entryCounts.set(targetId, count);
        if (count > this.maxEntriesPerTarget + 200) this.load(targetId);
    }

    writeAll(file, entries) {
        const content = entries.length ? `${entries.map((entry) => JSON.stringify(entry)).join("\n")}\n` : "";
        fs.writeFileSync(file, content, "utf8");
    }
}

module.exports = { DevControlLogStore };
