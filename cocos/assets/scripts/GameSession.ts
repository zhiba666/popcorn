import { Game, type Preset } from './Game';

const saveInterval = 10;

// undefined means no save. null means storage could not be read, so even a
// restart must not replace a possibly valid record in this session.
export class GameSession {
    private current: Game;
    private readonly readFailed: boolean;
    private recovery?: { raw: string; task: Generator<void> };
    private background?: string;
    private untilSave = saveInterval;

    constructor(saved: string | null | undefined, private readonly deferOffline: boolean,
                private readonly write: (data: string) => void, private readonly writeFailed: () => void) {
        this.readFailed = saved === null;
        this.current = this.restore(saved ?? undefined);
        if (this.readFailed) this.current.loadFailed = true;
    }

    get game() { return this.current; }
    get restoring() { return !!this.recovery; }
    get suspended() { return this.background !== undefined; }

    private restore(raw?: string) {
        if (!raw || !this.deferOffline) return new Game(raw);
        return new Game(raw, task => { this.recovery = { raw, task }; });
    }

    continueRestore(budgetMs: number) {
        if (!this.recovery) return;
        const start = Date.now();
        try {
            do {
                if (this.recovery.task.next().done) {
                    this.recovery = undefined;
                    return;
                }
            } while (Date.now() - start < budgetMs);
        } catch {
            this.recovery = undefined;
            this.current.loadFailed = true;
        }
    }

    tick(dt: number) {
        this.untilSave -= dt;
        if (this.untilSave <= 0) this.save();
    }

    save(data?: string) {
        if (this.current.loadFailed || this.restoring || (this.suspended && data === undefined)) return;
        try {
            this.write(data ?? this.current.save());
        } catch {
            this.writeFailed();
        }
        this.untilSave = saveInterval;
    }

    restart(mode: Preset) {
        if (this.readFailed || this.suspended || this.restoring) return false;
        const next = Game.preset(mode);
        next.music = this.current.music;
        next.sound = this.current.sound;
        // Replace the save in one write before discarding the live game.
        try {
            this.write(next.save());
        } catch {
            return false;
        }
        this.current = next;
        this.untilSave = saveInterval;
        return true;
    }

    hide() {
        if (this.suspended) return;
        // A partial replay must resume from the original timestamp, not a
        // partially settled world that could pay a delivery twice.
        if (this.recovery) {
            this.background = this.recovery.raw;
            this.recovery = undefined;
        } else {
            this.background = this.current.save();
            this.save(this.background);
        }
    }

    show() {
        if (this.background === undefined) return false;
        if (!this.current.loadFailed) {
            const previous = this.current;
            this.current = this.restore(this.background);
            this.current.resumeSession(previous);
        }
        this.background = undefined;
        return true;
    }
}
