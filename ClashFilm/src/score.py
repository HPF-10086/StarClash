"""Render the 240-frame clash cue with NumPy. No external recordings or plug-ins."""
from pathlib import Path
import wave
import numpy as np

SR = 48000
FPS = 24
LENGTH = 240 * SR // FPS
TAU = 2 * np.pi
rng = np.random.default_rng(404)
bus = np.zeros((LENGTH, 2))


def clock(duration):
    return np.arange(round(SR * duration)) / SR


def unit(signal):
    return signal / np.sqrt(np.mean(signal ** 2) + 1.e-16)


def filter_bank(signal, bands):
    """Resonances given by frequency, bandwidth (octaves) and gain."""
    f = np.fft.rfftfreq(len(signal), 1 / SR)
    curve = np.zeros_like(f)
    logf = np.log2(np.maximum(f, 1))
    for center, width, gain in bands:
        curve += gain * np.exp(-.5 * ((logf - np.log2(center)) / width) ** 2)
    return np.fft.irfft(curve * np.fft.rfft(signal), n=len(signal))


def fog(t, center, width=.55):
    return unit(filter_bank(rng.standard_normal(len(t)), [(center, width, 1)]))


def wobble(t, rate):
    knots = np.arange(0, t[-1] + 1 / rate, 1 / rate)
    return np.interp(t, knots, rng.standard_normal(len(knots)))


def phase(freq):
    return np.cumsum(freq) * (TAU / SR)


def shape(t, attack, decay):
    return -np.expm1(-t / attack) * np.exp(-t / decay)


def place(frame, signal, gain, pan=0):
    start = round((frame - 1) * SR / FPS)
    length = min(LENGTH - start, len(signal))
    if length <= 0:
        return
    ramp = min(length // 2, 320)
    track = gain * signal[:length].copy()
    track[-ramp:] *= np.linspace(1, 0, ramp)
    bus[start:start + length] += track[:, None] * np.sqrt([1 - pan, 1 + pan])


def atmosphere():
    t = clock(10)
    # Slow bowed bass with a dark fifth and gently drifting partials.
    swell = np.interp(t * FPS + 1,
                      [1, 18, 45, 75, 81, 85, 113, 137, 146, 157, 177, 195, 201, 240],
                      [.36, .57, .72, 1, .05, .33, .58, 1, .12, .64, .35, .8, .32, .17])
    for side in [-1, 1]:
        for fundamental, amt in [(36.71, .024), (55., .014), (77.78, .0045)]:
            theta = phase(fundamental * (1 + .004 * wobble(t, 4) + .0011 * side))
            bowed = sum(np.sin(k * theta + rng.uniform(0, TAU)) / k ** 1.45
                        for k in range(1, 9))
            place(1, bowed * swell, amt, side * .66)
        air = .008 * fog(t, 111, .92) + .0018 * fog(t, 1780, .95)
        place(1, air * (.95 + .17 * wobble(t, 2)), 1., side)
        place(1, fog(t, 3650, .44) * swell ** 2, .0033, side)
    for start, dur, gain in [(1, .96, .043), (54, 1.07, .057), (113, 1.25, .065),
                             (170, .99, .062)]:
        t = clock(dur)
        tension = fog(t, 61) + .35 * fog(t, 199) + .048 * fog(t, 970)
        place(start, tension * (t / dur) ** 2.6, gain)


def breath(frame, dur, pan, gain, voiced):
    # An irregular, slightly split glottal pulse excites oral and nasal resonances.
    # Two filters cross-fade with the opening jaw.
    t = clock(dur)
    u = t / dur
    jaw = np.interp(u, [0, .14, .42, .77, 1], [.16, .65, 1, .43, .1])
    wind = fog(t, 770, 1.23) + .26 * fog(t, 2970, .67)
    source = wind * .34
    if voiced:
        pitch = 29 + 17 * jaw + 5 * wobble(t, 14) + 4 * wobble(t, 83)
        a = phase(pitch)
        glottis = np.maximum(np.cos(a), 0) ** 8
        growl = glottis * (1 + .4 * np.cos(.5 * a) + .4 * wobble(t, 46))
        source += (2.8 * growl + .62 * growl * wind + .14 * fog(t, 166, .68)) * jaw
    low = filter_bank(source, [(141,.38,1.1), (327,.24,1.), (627,.23,.75),
                               (1260,.18,.32), (2530,.21,.16)])
    high = filter_bank(source, [(185,.34,1.2), (448,.23,1.4), (862,.24,.75),
                                (1730,.17,.32), (3300,.24,.19)])
    voice = unit(low + (high - low) * jaw + .047 * wind)
    envelope = np.sin(np.pi * u ** .78) ** .88 * (1 + .1 * wobble(t, 19))
    place(frame, voice * envelope, gain, pan)


def rush(end_frame, dur, gain, direction):
    t = clock(dur)
    u = t / dur
    env = np.sin(np.pi * u ** 1.65) ** 1.9
    noise = fog(t, 171, .74) + .47 * fog(t, 537, .57) + .14 * fog(t, 1750, .7)
    for side in [-1, 1]:
        pan = .5 + side * direction * (u - .59)
        place(end_frame - FPS * dur + 1, noise * pan * env, gain, side)


def strike(frame, gain, pan, pitch=1, contact='metal'):
    # A short, stiff attack precedes the weight of the body and the ringing shell.
    t = clock(1.32)
    low = np.sin(phase(pitch * (40 + 107 * np.exp(-t * 36) + 24 * np.exp(-t * 8))))
    thump = np.tanh(1.36 * low) * shape(t, .0017, .197)
    core = fog(t, 91 * pitch, .62) * shape(t, .0024, .127)
    snap = (fog(t, 290, .71) + .59 * fog(t, 1230) + .38 * fog(t, 3580))
    bass, body, transient, ring = {
        'metal': (.41, .157, .159, .022),
        'hoof': (.17, .224, .111, .007),
        'land': (.21, .176, .068, .002),
        'rumble': (.28, .086, .003, .001)
    }[contact]
    hit = bass * thump + body * core + transient * snap * shape(t, .00056, .032)
    place(frame, hit, gain, pan)
    for side in [-1, 1]:
        modes = [(226, .24), (389, .14), (591, .105), (1003, .064),
                 (1630, .053), (2813, .039), (4100, .024)]
        clang = sum(np.sin(TAU * f * t * pitch * rng.uniform(.99, 1.01)) *
                    shape(t, .0009, length) for f, length in modes)
        place(frame + .09, clang, gain * ring, pan + side * .38)


def water(frame, gain, pan):
    t = clock(.87)
    for side in [-1, 1]:
        splash = fog(t, 430, .68) * shape(t, .002, .086)
        spray = (.56 * fog(t, 1920, .86) + .32 * fog(t, 5180, .56)) * shape(t, .013, .173)
        foam = (splash + spray) * (.93 + .4 * wobble(t, 117))
        for _ in range(150):
            dt = clock(rng.uniform(.008, .032))
            start = round(rng.exponential(.168) * SR)
            if start + len(dt) < len(t):
                freq = rng.uniform(850, 5200)
                drop = np.sin(phase(freq * (1 + 5 * dt))) * shape(dt, .0004, .002)
                foam[start:start + len(dt)] += .105 * drop
        place(frame, foam, gain * .043, pan + side * .38)


def grind(frame, dur, gain, pan):
    t = clock(dur)
    grain = (.45 + .49 * wobble(t, 28)) ** 2
    pulse = np.sin(t * np.pi / dur) ** .69
    grit = (fog(t, 209, .66) + .37 * fog(t, 962, .51) + .26 * fog(t, 3500, .32))
    stress = sum(fog(t, freq, .046) for freq in [173, 315, 638, 2144])
    place(frame, (grit * grain + .19 * stress) * pulse, gain, pan)


def mix():
    atmosphere()
    strike(1, .31, 0, .92, 'rumble')
    breath(6, 1.39, .36, .06, True)
    breath(31, .81, -.42, .041, False)
    grind(46, .48, .026, -.31)
    water(49, .51, -.35)
    strike(56, .31, -.32, 1.38, 'hoof')
    for f, amp in [(64, .37), (70, .50), (76, .48)]:
        strike(f, amp, -.23, 1.43, 'hoof')
        water(f, .47, -.23)
    rush(81, .47, .097, 1)
    strike(81, 1.22, -.06)
    water(81, 1.06, 0)
    grind(87, 1.55, .019, -.08)
    breath(89, 1.65, .31, .057, True)
    strike(133, .43, -.29, 1.28, 'hoof')
    water(133, .63, -.29)
    rush(146, .38, .102, 1)
    strike(146, 1.1, .12, 1.13)
    water(146, .69, .09)
    strike(161, .66, .35, .94, 'land')
    water(161, 1.46, .37)
    breath(173, .97, .38, .075, True)
    rush(196, .41, .117, -1)
    strike(196, 1.12, -.09, .92)
    water(196, .57, .04)
    strike(211, .56, -.3, 1.22, 'land')
    water(211, 1.26, -.29)
    breath(212, 1.03, -.21, .042, False)


def master():
    # Sparse reflection taps and a diffuse stereo decay.
    t = clock(1.19)
    for side in range(2):
        impulse = fog(t, 740, 1.49) * shape(t, .034, .216)
        impulse *= .14 / np.linalg.norm(impulse)
        for delay, amp in [(.031, .13), (.059, .088), (.096, .056), (.135, .063)]:
            impulse[int((delay + rng.uniform(-.005, .005)) * SR)] += amp
        n = len(bus) + len(impulse) - 1
        wet = np.fft.irfft(np.fft.rfft(bus[:, side], n) * np.fft.rfft(impulse, n), n)
        bus[:, side] += wet[:LENGTH]
    bus[:480] *= np.linspace(0, 1, 480)[:, None]
    bus[-18000:] *= np.linspace(1, 0, 18000)[:, None]
    out = .92 * np.tanh(1.85 * bus)
    target = Path(__file__).resolve().parents[1] / 'proof' / 'score.wav'
    target.parent.mkdir(exist_ok=True)
    with wave.open(str(target), 'wb') as fp:
        fp.setparams((2, 2, SR, LENGTH, 'NONE', 'PCM'))
        fp.writeframes(np.rint(out * 32767).astype('<i2').tobytes())
    print(target, len(out) / SR, 'seconds, peak', np.max(np.abs(out)))


if __name__ == '__main__':
    mix()
    master()
