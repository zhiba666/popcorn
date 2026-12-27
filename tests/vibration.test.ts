import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { deviceVibration } from '../cocos/assets/scripts/engine/Vibration';

const getSystemInfoSync = () => ({ platform: 'android' });

test('Douyin vibration tolerates unsupported devices and host failures', () => {
    equal(deviceVibration({ getSystemInfoSync }), undefined);
    equal(deviceVibration({ getSystemInfoSync: () => ({ platform: 'windows' }), vibrateShort() {} }), undefined);
    for (const mode of ['success', 'error', 'rejected']) {
        let calls = 0;
        const pulse = deviceVibration({ getSystemInfoSync, vibrateShort({ fail }) {
            calls++;
            if (mode === 'error') throw Error('no vibration motor');
            if (mode === 'rejected') fail();
        } });
        ok(pulse);
        pulse();
        pulse();
        equal(calls, mode === 'success' ? 2 : 1);
    }
});

test('a milestone uses one long pulse and later calls fall back independently after failure', () => {
    const calls: string[] = [];
    let reject!: () => void;
    const pulse = deviceVibration({
        getSystemInfoSync,
        vibrateShort() { calls.push('short'); },
        vibrateLong({ fail }) { calls.push('long'); reject = fail; },
    });
    ok(pulse);
    pulse('long');
    reject();
    pulse();
    pulse('long');
    deepStrictEqual(calls, ['long', 'short', 'short']);
});

test('short-only devices still mark milestones and long-only devices skip routine feedback', () => {
    const calls: string[] = [];
    const short = deviceVibration({ getSystemInfoSync, vibrateShort() { calls.push('short'); } });
    const long = deviceVibration({ getSystemInfoSync, vibrateLong() { calls.push('long'); } });
    ok(short && long);
    short('long');
    long();
    long('long');
    deepStrictEqual(calls, ['short', 'long']);
});
