import { customerCodes, customersPerLine, orders, ordersPerCustomer, productNames } from '../Config';
import type { Order } from '../Config';

function supplied(order: Order, openLines: number) {
    return order.stage < openLines && order.needs.every(item => item.product < openLines);
}

// Completed visits must form a prefix for each customer, in any interleaving.
export function validOrderProgress(done: unknown, nextProduct?: number): done is string[] {
    if (!Array.isArray(done) || done.length > orders.length) return false;
    const openLines = nextProduct ?? productNames.length;
    const visits = new Uint8Array(customerCodes.length);
    for (const id of done) {
        if (typeof id !== 'string') return false;
        const customer = customerCodes.indexOf(id[0]);
        if (customer < 0 || visits[customer] >= ordersPerCustomer) return false;
        const order = orders[customer * ordersPerCustomer + visits[customer]++];
        if (order.id !== id || !supplied(order, openLines)) return false;
    }
    return true;
}

// Opening a line releases three chains, even when their next recipe uses a future line.
export function currentOrders(done: readonly string[], nextProduct?: number): Order[] {
    const count = (nextProduct ?? productNames.length) * customersPerLine;
    const visits = new Uint8Array(customerCodes.length);
    for (const id of done) visits[customerCodes.indexOf(id[0])]++;
    const current: Order[] = [];
    for (let i = 0; i < count; i++) {
        if (visits[i] < ordersPerCustomer) current.push(orders[i * ordersPerCustomer + visits[i]]);
    }
    return current;
}

// A preset cannot skip an unavailable order to finish a later visit.
export function presetOrders(openLines: number, completedLines: number): string[] {
    const done: string[] = [];
    for (let i = 0; i < completedLines * customersPerLine; i++) {
        for (let j = 0; j < ordersPerCustomer; j++) {
            const order = orders[i * ordersPerCustomer + j];
            if (!supplied(order, openLines)) break;
            done.push(order.id);
        }
    }
    return done;
}
