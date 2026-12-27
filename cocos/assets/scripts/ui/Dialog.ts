import type { Paint } from '../Paint';
import { closeButton, heading, paper } from '../Ui';
import type { Hit } from '../Ui';

export interface Dialog {
    p: Paint;
    hit: Hit;
    close: () => void;
    closePressed?: boolean;
}

export function frame({ p, hit, close, closePressed }: Dialog, title: string, height: number) {
    const y = Math.round((1334 - height) / 2);
    paper(p, 51, y, 648, height);
    heading(p, title, y + 62, 37);
    closeButton(p, 642, y + 63, closePressed);
    hit(598, y + 21, 90, 90, close, 'close');
    return y;
}
