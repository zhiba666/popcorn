export type Vibrate = (duration?: 'short' | 'long') => void;

export interface VibrationDevice {
    getSystemInfoSync(): { platform?: string };
    vibrateShort?(options: { fail: () => void }): void;
    vibrateLong?(options: { fail: () => void }): void;
}

export function deviceVibration(device: VibrationDevice): Vibrate | undefined {
    if (!device.vibrateShort && !device.vibrateLong) return;
    try {
        const platform = device.getSystemInfoSync().platform ?? '';
        if (/^(devtools|windows|mac|macos|linux|pc)$/i.test(platform)) return;
    } catch { /* Some hosts only expose the vibration API. */ }

    // A missing long pulse can fall back to a short one. Never turn frequent
    // pickups into long pulses, or retry a failed call during the same gesture.
    const pulses = { short: device.vibrateShort, long: device.vibrateLong };
    return (duration = 'short') => {
        const kind = duration === 'long' && pulses.long ? 'long' : 'short';
        const pulse = pulses[kind];
        if (!pulse) return;
        const fail = () => { pulses[kind] = undefined; };
        try { pulse.call(device, { fail }); }
        catch { fail(); }
    };
}
