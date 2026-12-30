import type { Paint } from '../Paint';
import { cream, dismissPage, dismissSeconds, enamel, panelLift } from '../Ui';
import { H, W } from '../Viewport';
import { drawNotice } from '../board/BoardHints';
import type { MainPage } from './Navigation';

export type Modal = 'calendar' | 'demand' | 'chain' | 'settlement' | 'warehouse' | 'config' | 'restart' | '';

// Presentation state only. Play handles the commands behind the controls.
export class PlayOverlays {
    modal: Modal = '';
    private openedAt = -1;
    readonly toggledAt = { music: -1, sound: -1 };
    private closing?: { modal: Modal; at: number };
    private toast = '';
    private toastStart = 0;
    private toastUntil = 0;

    get dismissing() { return !!this.closing; }
    clearDismissal() { this.closing = undefined; }
    age(time: number) { return time - this.openedAt; }

    open(modal: Modal, time: number, dismiss = false) {
        const old = this.modal;
        this.closing = dismiss && old && old !== 'settlement' ? { modal: old, at: time } : undefined;
        if (modal && modal !== old) this.openedAt = time;
        this.modal = modal;
        this.clearToast();
    }

    notify(text: string, time: number, seconds: number) {
        this.toast = text;
        this.toastStart = time;
        this.toastUntil = time + seconds;
    }
    clearToast() { this.toastUntil = 0; }
    hasToast(time: number) { return this.toastUntil > time; }

    // Include the last frame of each effect to erase the previous pose.
    advance(time: number, dt: number) {
        if (this.closing && time - this.closing.at >= dismissSeconds) this.clearDismissal();
        const notice = this.hasToast(time - dt) &&
            (time - this.toastStart < .13 + dt || this.toastUntil - time < .16);
        const toggling = this.modal === 'config' &&
            time - Math.max(this.toggledAt.music, this.toggledAt.sound) < .18 + dt;
        const sheet = this.modal === 'chain' || this.modal === 'warehouse' ||
            this.modal === 'calendar' || this.modal === 'demand';
        return notice || toggling || !!this.closing || this.age(time) < (sheet ? .43 : .24) + dt;
    }

    drawDialog(p: Paint, time: number, extra: number, bleed: number, settlement: number,
               draw: (modal: Modal, shift: number) => void) {
        const display = (modal: Modal, dy = 0) => {
            const sale = modal === 'settlement', age = this.age(time);
            const progress = sale ? settlement : .68 + .32 * Math.min(1, age / .14);
            const opacity = Math.round(158 * progress).toString(16).padStart(2, '0');
            const offset = sale ? (1 - progress) * (1160 + extra / 2) : panelLift(age);
            p.box(0, -bleed, W, H + extra + bleed, 0, '#281609' + opacity);
            draw(modal, extra / 2 + offset + dy);
        };
        const old = this.closing;
        if (old) dismissPage(p, time - old.at, dy => display(old.modal, dy));
        else display(this.modal);
    }

    drawToast(p: Paint, time: number, page: MainPage, anchor: number, farmElapsed: number) {
        const age = time - this.toastStart, left = this.toastUntil - time;
        if (page === 'board') return drawNotice(p, this.toast, anchor, age, left);
        const w = Math.min(700, 105 + this.toast.length * 26);
        const fade = Math.min(1, left / .16);
        const y = anchor + 11 * (1 - Math.min(1, age / .13)) ** 2 - 7 * (1 - fade);
        if (p.image) {
            enamel(p, 'cocoa', 375, y, w, 70, fade);
            p.image(page === 'farm' ? 'uiLeaf' : 'uiGear', 419 - w / 2, y, 42, 42,
                fade, -.5 * (1 - Math.min(1, age / .24)));
        } else p.box((W - w) / 2, y - 35, w, 70, 32, '#422313ed');
        const ink = cream + Math.round(fade * 255).toString(16).padStart(2, '0');
        p.text(this.toast, 396, y, 25, ink, true, 'center', w - 87);
        // The board clock is paused while FarmScreen advances the game.
        this.toastUntil -= farmElapsed;
        this.toastStart -= farmElapsed;
    }
}
