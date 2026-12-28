import type { ArtName } from '../ArtBundles';

export type AudioBundle = 'audio' | 'audio-indoor';
export type PackageName = Exclude<ArtName, 'resources'> | AudioBundle;
export const cancelled = new Error('已离开分包所属页面');

const delay = [3000, 10000, 30000];

export class RetryWindow {
    private failures = 0;
    private next = 0;

    ready(now: number) { return now >= this.next; }
    fail(now: number) {
        this.next = now + delay[Math.min(this.failures++, delay.length - 1)];
    }
    reset() { this.failures = this.next = 0; }
}

interface Job<T> {
    name: PackageName;
    promise: Promise<T>;
    resolve: (value: T) => void;
    reject: (error: unknown) => void;
    background: boolean;
    running: boolean;
}

// Only the bundle handle is cached here. Textures and audio clips have shorter lifetimes.
export class BundleQueue<T> {
    private readonly jobs = new Map<PackageName, Job<T>>();
    private readonly ready = new Map<PackageName, T>();
    private readonly retry = new Map<PackageName, RetryWindow>();
    private running = 0;
    private warming = 0;
    private paused = false;
    private stopped = false;
    private coolUntil = 0;

    constructor(private readonly download: (name: PackageName) => Promise<T>,
                private readonly now = () => Date.now()) {}

    get cooling() { return this.now() < this.coolUntil; }
    get canWarm() {
        return !this.stopped && !this.paused && !this.cooling && !this.warming &&
            this.running < 2 && this.jobs.size === this.running;
    }

    // Speculative work never forms a backlog. The caller re-evaluates relevance
    // on the next frame, including after a failed download or a page change.
    prefetch(name: PackageName): T | undefined {
        const loaded = this.ready.get(name);
        if (loaded || !this.canWarm || this.retry.get(name)?.ready(this.now()) === false) return loaded;
        void this.request(name, true).catch(error => {
            if (error !== cancelled) console.warn('分包预载失败', name, error);
        });
    }

    request(name: PackageName, background = false): Promise<T> {
        if (this.stopped) return Promise.reject(cancelled);
        const loaded = this.ready.get(name);
        if (loaded) return Promise.resolve(loaded);
        const existing = this.jobs.get(name);
        if (existing) {
            if (!background && existing.background) {
                if (existing.running) --this.warming;
                existing.background = false;
                this.pump();
            }
            return existing.promise;
        }
        if (background && !this.canWarm) return Promise.reject(cancelled);
        let resolve!: (value: T) => void, reject!: (error: unknown) => void;
        const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
        this.jobs.set(name, {name, promise, resolve, reject, background, running: false});
        this.pump();
        return promise;
    }

    private pump() {
        if (this.paused || this.stopped) return;
        for (const job of this.jobs.values()) {
            if (this.running >= 2) return;
            if (job.running) continue;
            job.running = true;
            ++this.running;
            if (job.background) ++this.warming;
            void this.start(job);
        }
    }

    private async start(job: Job<T>) {
        const { name } = job;
        try {
            const bundle = await this.download(name);
            if (this.stopped) throw cancelled;
            this.ready.set(name, bundle);
            this.retry.delete(name);
            job.resolve(bundle);
        } catch (error) {
            if (!this.stopped) {
                const backoff = this.retry.get(name) ?? new RetryWindow();
                backoff.fail(this.now());
                this.retry.set(name, backoff);
            }
            job.reject(error);
        } finally {
            this.jobs.delete(name);
            --this.running;
            if (job.background) --this.warming;
            this.pump();
        }
    }

    // The platform owns requests that are already in flight. Let them finish,
    // but discard queued requests for pages the player has left.
    discardWaiting(keep: (name: PackageName) => boolean) {
        for (const job of this.jobs.values()) {
            if (!job.running && !keep(job.name)) {
                this.jobs.delete(job.name);
                job.reject(cancelled);
            }
        }
    }

    memoryWarning() { this.coolUntil = this.now() + 30000; }
    suspend() { this.paused = true; }
    resume() { this.paused = false; this.pump(); }
    destroy() {
        this.stopped = true;
        this.discardWaiting(() => false);
        this.retry.clear();
        this.ready.clear();
    }
}
