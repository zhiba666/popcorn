import { Factory, maxGene, type FactorySave } from './workshop/Factory';
import { capacityByStage, flavour } from './workshop/WorkshopLayout';
import { farmToSupply, type Farm } from './farm/Farm';
import { launchDays, productRoute, productTitles, machineProducts, machineNames, supplies } from './Config';

export const PRODUCTS = productTitles.map((_, i) => i);
export const machineTitles = [...machineProducts, ...machineNames.slice(14, 18)];
export const rawNames = supplies;
export const geneCost = [10, 100, 1000, 10000, 100000];
// Each row is a gene rank. Columns are the chances (%) of firing goods at levels 1–4.
const shotPercentages = [
    [100,  0,  0,  0],
    [ 90, 10,  0,  0],
    [ 75, 25,  0,  0],
    [ 60, 30, 10,  0],
    [ 40, 35, 25,  0],
    [ 20, 40, 25, 15],
] as const;

export function shotOdds(rank: number): readonly number[] {
    return shotPercentages[rank - 1];
}

function rollShot(rank: number) {
    const odds = shotOdds(rank);
    let roll = Math.random() * 100;
    for (let i = 0; i < odds.length; i++) {
        if (roll < odds[i]) return i + 1;
        roll -= odds[i];
    }
    throw Error('发射概率配置无效');
}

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
        for (const [area, ingredient] of farmToSupply.entries()) {
            const line = farm.fields[area].line;
            if (ingredient >= 2) line.readGene = () => this.state.genes[ingredient - 2];
            if (line.raw > line.recipeRaw) throw Error('加工配方异常');
        }
        // The first corn harvest can be processed before the dairy is purchased.
        if (!save) this.state.supplies[2] = 10;
    }

    deliverSupplies(load: number[]) {
        const stock = this.state.supplies;
        if (load.length !== 8 || !load.every((qty, i) => Number.isSafeInteger(qty) && qty >= 0 &&
            Number.isSafeInteger(stock[i] + qty))) throw Error('农庄供料数量无效');
        for (let i = 0; i < load.length; i++) stock[i] += load[i];
        this.startBaseMachines();
    }

    get next() { return machineRoute.find(id => !this.state.open[id]); }

    // The base machines use their own crop. Both finished series share
    // the flavour field, except dairy, which starts with ten portions.
    requiredField(id: number) {
        const ingredient = id < 2 ? id : 2 + flavour(id);
        return ingredient === 2 ? undefined : this.farm.fields[farmToSupply.indexOf(ingredient)];
    }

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
            const debut = firstDay(id);
            if (s.open[id]) {
                if (gap || day < debut || this.requiredField(id)?.open === false) return false;
                continue;
            }
            gap = true;
            // The rice base has no order of its own. Its first finished product requires it.
            if (id !== 1 && debut < day) return false;
        }
        return s.genes.every((rank, i) => rank === 1 || this.canModify(i, day));
    }

    canModify(flavour: number, day: number) {
        return Number.isInteger(flavour) && flavour >= 0 && flavour < 6 && day >= 2 &&
            this.farm.fields[farmToSupply.indexOf(flavour + 2)].open;
    }

    info(p: number) {
        return { open: this.state.open[p + 2], rank: this.state.genes[p % 6],
            stock: this.state.stock[p + 2][0] };
    }
    get products() { return PRODUCTS.map(p => this.info(p)); }

    // Game.fire has already reserved a free tile. No other action rolls a grade.
    take(p: number) {
        const id = p + 2;
        if (!this.state.open[id] || !this.state.stock[id]?.[0]) return 0;
        const level = rollShot(this.state.genes[p % 6]);
        this.state.stock[id][0]--;
        return level;
    }

    seed(qty: number) {
        for (const p of PRODUCTS) {
            const info = this.info(p);
            if (info.open && Number.isSafeInteger(info.stock + qty))
                this.state.stock[p + 2][0] += qty;
        }
    }
    get maxed() { return this.state.genes.every(rank => rank >= maxGene); }
}
