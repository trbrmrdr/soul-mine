export function serializeTweakpaneJson(value: unknown) {
    if (typeof value === "string") return value;
    const json = JSON.stringify(value, null, 2);
    return json ?? String(value);
}

function tryWriteWithSelection(text: string) {
    if (typeof document === "undefined" || !document.body) return false;
    const textarea = document.createElement("textarea");
    const previousFocus = document.activeElement as HTMLElement | null;
    textarea.value = text;
    textarea.readOnly = true;
    textarea.setAttribute("aria-hidden", "true");
    textarea.style.position = "fixed";
    textarea.style.left = "-10000px";
    textarea.style.top = "0";
    textarea.style.opacity = "0";

    try {
        document.body.appendChild(textarea);
        textarea.focus({ preventScroll: true });
        textarea.select();
        textarea.setSelectionRange(0, text.length);
        return document.execCommand("copy");
    } catch (_) {
        return false;
    } finally {
        textarea.remove();
        if (previousFocus?.isConnected) {
            try {
                previousFocus.focus({ preventScroll: true });
            } catch (_) {
                previousFocus.focus();
            }
        }
    }
}

function isSafariClipboardRuntime() {
    if (typeof navigator === "undefined") return false;
    return /Apple Computer/i.test(navigator.vendor)
        && /Safari\//i.test(navigator.userAgent)
        && !/(CriOS|FxiOS|EdgiOS|OPiOS)\//i.test(navigator.userAgent);
}

export async function writeTweakpaneClipboardText(text: string) {
    const preferSelectionCopy = isSafariClipboardRuntime();
    if (preferSelectionCopy && tryWriteWithSelection(text)) return;

    let clipboardError: unknown = null;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return;
        } catch (error) {
            // Safari объявляет Async Clipboard даже там, где contextmenu-запись
            // отклоняется с NotAllowedError. В этом случае нужен старый путь.
            clipboardError = error;
        }
    }

    if (!preferSelectionCopy && tryWriteWithSelection(text)) return;
    if (clipboardError) throw clipboardError;

    throw new Error("Clipboard API is unavailable or browser rejected clipboard copy");
}
