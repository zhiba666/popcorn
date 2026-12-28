import { AudioClip, AudioSource, Node } from 'cc';
import type { AudioBundle } from './BundleQueue';
import type { AssetManager } from 'cc';
import { cues, themes, type GameCue } from '../SoundDesign';
import type { MainPage } from '../ui/Navigation';

type Channel = {
    source: AudioSource; name: string; level: number; checkAt: number;
};
type Voice = { source: AudioSource; until: number; priority: number };
const samples = Array.from(new Set(Object.values(cues).flatMap(c => c.takes)));

function source(parent: Node, name: string, loop: boolean) {
    const node = new Node(name);
    parent.addChild(node);
    const player = node.addComponent(AudioSource);
    player.playOnAwake = false;
    player.loop = loop;
    player.volume = 0;
    return player;
}

function approach(from: number, to: number, step: number) {
    return from + Math.sign(to - from) * Math.min(step, Math.abs(to - from));
}

export class SoundStage {
    private readonly themes: Channel[];
    private readonly air: Channel[];
    private readonly voices: Voice[];
    private readonly loops = new Map<string, AudioClip>();
    private readonly foley = new Map<string, AudioClip>();
    private readonly positions = new Map<string, number>();
    private readonly next = new Map<GameCue, number>();
    private readonly rotation = new Map<GameCue, number>();
    private readonly retry = new Map<string, number>();
    private loadingSamples = 0;
    private disposed = false;
    private hidden = false;
    private musicOn = false;
    private effectsOn = false;
    private clock = 0;
    private duckUntil = 0;
    private focus = 1;
    private quietUntil = 0;
    private page?: MainPage;

    constructor(parent: Node, private readonly bundle: (name: AudioBundle) => AssetManager.Bundle | undefined) {
        const pair = (name: string) => [0, 1].map(i => ({
            name: '', source: source(parent, name + i, true), level: 0, checkAt: 0,
        }));
        this.themes = pair('Score');
        this.air = pair('Room');
        this.voices = Array.from({ length: 5 }, (_, i) =>
            ({ source: source(parent, 'Action' + i, false), until: 0, priority: 0 }));
    }

    // Loading is never on the critical path to the first playable frame.
    // A pending request owns its key. Its callback never starts playback.
    private request(key: string, load: (done: (error: Error | null) => void) => void) {
        if ((this.retry.get(key) ?? 0) > this.clock) return;
        this.retry.set(key, Infinity);
        load(error => {
            if (this.disposed) return;
            if (error) {
                this.retry.set(key, this.clock + 15);
                console.warn('声音资源加载失败', key, error);
            } else this.retry.delete(key);
        });
    }

    private prepare(theme: string, room: string) {
        // The action samples are shared. An indoor music-only session never
        // needs to download the farm score, and muting both skips the queue.
        const effects = this.effectsOn ? this.bundle('audio') : undefined;
        for (const key of [theme, room]) {
            if (!key || this.loops.has(key)) continue;
            const pack = key === themes.farm || key === 'breeze'
                ? effects ?? this.bundle('audio') : this.bundle('audio-indoor');
            if (!pack) continue;
            this.request(key, done => pack.load('loops/' + key, AudioClip, (error, clip) => {
                if (!error && !this.disposed) {
                    clip.addRef();
                    this.loops.set(key, clip);
                }
                done(error);
            }));
        }
        // Keep decoding bounded. A damaged sample must not silence other actions.
        if (!effects || this.foley.size === samples.length) return;
        for (const name of samples) {
            if (this.loadingSamples >= 5) break;
            if (this.foley.has(name)) continue;
            this.request(name, done => {
                this.loadingSamples++;
                effects.load('foley/' + name, AudioClip, (error, clip) => {
                    this.loadingSamples--;
                    if (!error && !this.disposed) {
                        clip.addRef();
                        this.foley.set(name, clip);
                    }
                    done(error);
                });
            });
        }
    }

    private clear(channel: Channel) {
        const { source, name } = channel;
        if (!name) return;
        const elapsed = source.currentTime;
        if (elapsed > 0) this.positions.set(name, elapsed);
        source.stop();
        source.clip = null;
        channel.level = 0;
        channel.name = '';
        channel.checkAt = 0;
    }

    private mix(pair: Channel[], name: string, gain: number, step: number) {
        // Keep the outgoing theme until the incoming one is available. A third
        // rapid switch reuses the quieter deck rather than stacking players.
        const clip = this.loops.get(name);
        let active = pair.find(c => c.name === name);
        if (name && !active) {
            const [a, b] = pair;
            const quiet = a.level < b.level ? a : b;
            if (!clip || (this.retry.get('play/' + name) ?? 0) > this.clock) active = quiet === a ? b : a;
            else {
                active = quiet;
                this.clear(active);
                active.name = name;
                active.source.volume = 0;
                active.source.clip = clip;
                const position = this.positions.get(name);
                if (position && position < clip.getDuration()) active.source.currentTime = position;
                active.source.play();
                active.checkAt = this.clock + 5;
            }
        }
        // Cocos prepares its player asynchronously after assigning a clip.
        // Keep the outgoing level steady until playback actually starts.
        if (active?.name && !active.source.playing) {
            if (this.clock >= active.checkAt) {
                this.retry.set('play/' + active.name, this.clock + 2);
                this.clear(active);
            }
            return;
        }
        if (active?.name) active.checkAt = this.clock + 2;
        for (const channel of pair) {
            if (!channel.name) continue;
            channel.level = approach(channel.level, channel === active ? 1 : 0, step);
            if (!channel.level) { this.clear(channel); continue; }
            const value = gain * Math.sin(channel.level * Math.PI / 2);
            if (Math.abs(channel.source.volume - value) > .0005) channel.source.volume = value;
        }
    }

    music(enabled: boolean) {
        this.musicOn = enabled;
        if (!enabled) for (const channel of this.themes) this.clear(channel);
    }

    effects(enabled: boolean) {
        this.effectsOn = enabled;
        if (!enabled) {
            for (const channel of this.air) this.clear(channel);
            this.silence();
        }
    }

    update(dt: number, page: MainPage, focused: boolean, running: boolean) {
        if (this.hidden || this.disposed || !(dt > 0)) return;
        const step = Math.min(dt, .1);
        this.clock += step;
        if (this.page && this.page !== page) this.cue('travel');
        this.page = page;
        const theme = this.musicOn ? themes[page] : '';
        const room = !this.effectsOn ? '' : page === 'farm' ? 'breeze'
            : page === 'factory' && running ? 'wheels' : '';
        if (this.effectsOn || this.musicOn) this.prepare(theme, room);
        const target = this.clock < this.duckUntil ? .39 : focused ? .67 : 1;
        this.focus = approach(this.focus, target, step * (target < this.focus ? 8 : 1.4));
        this.mix(this.themes, theme, .55 * this.focus, step / .92);
        this.mix(this.air, room, .31 * this.focus, step / .54);
        // An obsolete load can finish after switching pages. Release it too.
        this.loops.forEach((clip, name) => {
            if (name === theme || name === room) return;
            if (this.themes.some(c => c.name === name) || this.air.some(c => c.name === name)) return;
            this.loops.delete(name);
            clip.decRef();
        });
    }

    cue(event: GameCue, variant = 0) {
        if (!this.effectsOn || this.disposed || this.hidden) return;
        const { takes, priority, gap, gain, duck } = cues[event];
        const now = this.clock;
        if (now < (this.next.get(event) ?? 0) || (!priority && now < this.quietUntil)) return;
        const pitched = event === 'combine';
        let index = pitched ? Math.min(variant, takes.length - 1) : this.rotation.get(event) ?? 0;
        let clip = this.foley.get(takes[index]);
        // Skip missing takes in rotation order. For a combo, stay near its intended pitch.
        for (let d = 1; !clip && d < takes.length; ++d) {
            if (pitched) {
                if (index >= d) clip = this.foley.get(takes[index - d]);
                if (!clip && index + d < takes.length) clip = this.foley.get(takes[index + d]);
            } else {
                index = (index + 1) % takes.length;
                clip = this.foley.get(takes[index]);
            }
        }
        if (!clip) return; // A late action is more distracting than a missed one.
        let voice = this.voices.find(v => v.until <= now && v.source.clip === clip)
            ?? this.voices.find(v => v.until <= now);
        if (!voice) {
            voice = this.voices.reduce((a, b) => a.priority < b.priority ||
                a.priority === b.priority && a.until <= b.until ? a : b);
            if (voice.priority > priority) return;
            voice.source.stop();
        }
        this.next.set(event, now + gap);
        if (!pitched) this.rotation.set(event, (index + 1) % takes.length);
        if (priority) this.quietUntil = now + Math.max(.32, duck);
        if (duck) this.duckUntil = Math.max(this.duckUntil, now + duck);
        voice.until = now + (clip.getDuration() || .35);
        voice.priority = priority;
        voice.source.clip = clip;
        voice.source.volume = gain;
        voice.source.play();
    }

    private silence() {
        this.duckUntil = this.quietUntil = 0;
        this.next.clear();
        for (const voice of this.voices) {
            voice.source.stop();
            voice.source.clip = null;
            voice.until = 0;
        }
    }

    suspend() {
        this.hidden = true;
        this.silence();
        for (const c of [...this.themes, ...this.air]) {
            if (c.name) {
                c.source.volume = 0;
                c.source.pause();
            }
        }
    }

    resume() {
        this.hidden = false;
        this.focus = 0;
        for (const c of [...this.themes, ...this.air]) {
            if (c.name && !c.source.playing) {
                c.source.play();
                c.checkAt = this.clock + 5;
            }
        }
    }

    destroy() {
        this.disposed = true;
        this.silence();
        for (const c of [...this.themes, ...this.air]) this.clear(c);
        this.loops.forEach(clip => clip.decRef());
        this.loops.clear();
        this.foley.forEach(clip => clip.decRef());
        this.foley.clear();
    }
}
