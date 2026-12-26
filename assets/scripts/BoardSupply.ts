import { Factory, maxGene, type FactorySave } from './workshop/Factory';
import { capacityByStage } from './workshop/WorkshopLayout';
import { farmToSupply, type Farm } from './farm/Farm';
import { launchDays, productRoute, productTitles, machineProducts, machineNames, supplies } from './Config';

export const PRODUCTS = productTitles.map((_, i) => i);
export const machineTitles = [...machineProducts, ...machineNames.slice(14, 18)];
export const rawNames = supplies;
export const geneCost = [10, 100, 1000, 10000, 100000];
export const offlineLimit = 8 * 3600;
export const counterpart = (p: number) => (p + 6) % 12;
export const machineRoute = [0, ...productRoute.map(p => p + 2)];
const dates: number[] = [1, ...launchDays];
// Ordinary rice cakes have their own blueprint before the first finished rice cake.
const rice = machineRoute.indexOf(8);
machineRoute.splice(rice, 0, 1);
dates.splice(rice, 0, dates[rice] - 1);
export const firstDay = (id: number) => dates[machineRoute.indexOf(id)];

export class BoardSupply extends Factory {
    constructor(private readonly farm: Farm, save?: FactorySave) {
        super(save);
        // The first box of corn can be processed before the dairy is purchased.
        if (!save) this.state.supplies[2] = 10;
    }

    deliverSupplies(load: number[]) {
        const stock = this.state.supplies;
        if (load.length !== 8 || !load.every((qty, i) => Number.isSafeInteger(qty) && qty >= 0 &&
            Number.isSafeInteger(stock[i] + qty))) throw Error('农庄供料数量无效');
        for (let i = 0; i < load.length; i++) stock[i] += load[i];
    }

    get next() { return machineRoute.find(id => !this.state.open[id]); }

    stageAt(day: number) {
        const built = this.state.open.slice(2, 14).filter(Boolean).length;
        const id = this.next;
        const reserved = built + Number(built < 10 && id !== undefined && id >= 2 && firstDay(id) <= day);
        return capacityByStage.findIndex(count => reserved <= count);
    }

    validFor(day: number) {
        const s = this.state;
        if (this.stageAt(day) !== s.stage) return false;
        let gap = false;
        for (const id of machineRoute) {
            if (s.open[id] && (gap || day < firstDay(id))) return false;
            if (!s.open[id]) {
                if (id !== 1 && firstDay(id) < day) return false;
                gap = true;
            }
        }
        return s.genes.every((rank, i) => rank === 1 || this.canModify(i, day)) &&
            s.stock.every((row, i) => i < 2 || row.every((qty, k) => !qty || k < s.genes[(i-2)%6]));
    }

    canModify(flavour: number, day: number) {
        return Number.isInteger(flavour) && flavour >= 0 && flavour < 6 && day >= 2 &&
            this.farm.fields[farmToSupply.indexOf(flavour + 2)].open;
    }

    info(p: number) {
        const row = this.state.stock[p + 2];
        return { open: this.state.open[p + 2], rank: this.state.genes[p % 6],
            stock: row.reduce((n, amount) => n + amount, 0) };
    }
    get products() { return PRODUCTS.map(p => this.info(p)); }

    take(p: number) {
        if (!this.state.open[p + 2]) return 0;
        const row = this.state.stock[p + 2], k = row.findIndex(n => n > 0);
        if (k < 0) return 0;
        row[k]--;
        return k + 1;
    }

    // Debug stock is additive so old grades survive a gene change.
    seed(qty: number) {
        for (const p of PRODUCTS) {
            const info = this.info(p);
            if (info.open && Number.isSafeInteger(info.stock + qty))
                this.state.stock[p + 2][info.rank - 1] += qty;
        }
    }
    get maxed() { return this.state.genes.every(rank => rank >= maxGene); }
}
