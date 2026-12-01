import "../style/toast.css";

type ToastOptions = {
    actionLabel?: string;
    onAction?: () => void | Promise<void>;
    duration?: number;
};

let host: HTMLElement | undefined;
let timer: number | undefined;

function ensureHost(): HTMLElement {
    if (host) return host;
    host = document.createElement("div");
    host.className = "toast-host";
    host.setAttribute("role", "status");
    host.setAttribute("aria-live", "polite");
    document.body.appendChild(host);
    return host;
}

export function hideToast() {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = undefined;
    host?.replaceChildren();
}

/**
 * Shows a short confirmation at the bottom of the screen.
 * With an action (for example Undo) it stays a little longer.
 */
export function showToast(message: string, opts: ToastOptions = {}) {
    const el = ensureHost();
    hideToast();

    const toast = document.createElement("div");
    toast.className = "toast";
    const text = document.createElement("span");
    text.textContent = message;
    toast.appendChild(text);

    if (opts.actionLabel && opts.onAction) {
        const action = document.createElement("button");
        action.type = "button";
        action.textContent = opts.actionLabel;
        action.addEventListener("click", async () => {
            action.disabled = true;
            hideToast();
            try {
                await opts.onAction!();
            } catch (error) {
                console.error("Toast action failed", error);
                showToast("Couldn’t do that. Try again.");
            }
        });
        toast.appendChild(action);
    }

    el.appendChild(toast);
    timer = window.setTimeout(hideToast, opts.duration ?? (opts.onAction ? 7000 : 3500));
}
