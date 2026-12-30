import type { MainPage } from './Navigation';

// FarmScreen also runs by itself in the art viewer. In the game it shares
// this single route with Play, including when a shortcut bypasses the dock.
export class PageRouter {
    private page: MainPage = 'board';
    private leaveFarm?: () => void;

    get current() { return this.page; }

    enterFarm(leave: () => void) {
        this.page = 'farm';
        this.leaveFarm = leave;
    }

    show(page: MainPage) {
        if (page === this.page) return;
        if (this.page === 'farm') {
            this.leaveFarm?.();
            this.leaveFarm = undefined;
        }
        this.page = page;
    }
}
