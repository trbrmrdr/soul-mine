export function serializeTweakpaneJson(value: unknown) {
    if (typeof value === "string") return value;
    const json = JSON.stringify(value, null, 2);
    return json ?? String(value);
}

export async function writeTweakpaneClipboardText(text: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return;
    }
    if (typeof document === "undefined") {
        throw new Error("Clipboard API is unavailable");
    }

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.readOnly = true;
    textarea.style.position = "fixed";
    textarea.style.left = "-10000px";
    textarea.style.top = "0";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand("copy");
    textarea.remove();
    if (!copied) throw new Error("Browser rejected clipboard copy");
}
