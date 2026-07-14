import { TimelinePlayerUI } from "../../../../../base/tweakpane/TimelinePlayerUI";
import { FlightCorridorEditorSession } from "./FlightCorridorEditorSession";

export type FlightCorridorEditorTimelineOptions = {
    /** Канонический owner preview-clock; session используется только как fallback. */
    onSeek?: (seconds: number) => void;
    onSeekDelta?: (deltaSeconds: number) => void;
    onTogglePause?: () => void;
};

/** Тонкий runtime-only adapter общего нижнего TimelinePlayerUI. */
export class FlightCorridorEditorTimeline {
    private _player: TimelinePlayerUI | null = null;
    private _visible = false;

    constructor(
        readonly session: FlightCorridorEditorSession,
        private readonly _options: FlightCorridorEditorTimelineOptions = {},
    ) { }

    attach(parent: HTMLElement) {
        if (this._player) return;
        this._player = new TimelinePlayerUI(this.session.timeline, {
            onSeek: (seconds: number) => this._seek(seconds),
            onSeekDelta: (deltaSeconds: number) => this._seekDelta(deltaSeconds),
            onTogglePause: () => this._togglePause(),
        });
        this._player.attach(parent);
        this._player.setVisible(this._visible && this.session.timeline.ui_enable);
    }

    setVisible(visible: boolean) {
        this._visible = visible === true;
        this._player?.setVisible(this._visible && this.session.timeline.ui_enable);
        this._player?.sync();
    }

    sync() {
        this._player?.setVisible(this._visible && this.session.timeline.ui_enable);
        this._player?.sync();
    }

    dispose() {
        this._player?.dispose();
        this._player = null;
        this._visible = false;
    }

    private _seek(seconds: number) {
        if (this._options.onSeek) {
            this._options.onSeek(seconds);
            return;
        }
        this.session.seekSeconds(seconds);
    }

    private _seekDelta(deltaSeconds: number) {
        if (this._options.onSeekDelta) {
            this._options.onSeekDelta(deltaSeconds);
            return;
        }
        const nextSeconds = this.session.timeline.current_t + deltaSeconds;
        if (this._options.onSeek) {
            this._options.onSeek(nextSeconds);
            return;
        }
        this.session.seekSeconds(nextSeconds);
    }

    private _togglePause() {
        if (this._options.onTogglePause) {
            this._options.onTogglePause();
            return;
        }
        this.session.togglePause();
    }
}
