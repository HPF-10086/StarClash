"""Eclipse • ten-second stereo Foley and score, synthesized at 48 kHz."""
from pathlib import Path
import wave

import numpy as np

import score as s


def call(frame, duration, bull, gain, start, end):
    # Folds, turbulent air and independently excited subharmonics. Open the
    # resonant cavity on attack and narrow it as the jaw closes.
    t = s.clock(duration)
    u = t / duration
    jaw = np.interp(u, [0, .12, .29, .58, .88, 1], [.15, .68, 1, .81, .35, .09])
    vibrato = np.sin(2 * np.pi * 5.1 * t)
    pitch = (46 + 35 * jaw + 2 * vibrato if bull else 27 + 24 * jaw)
    pitch *= 1 + .052 * s.wobble(t, 17) + .032 * s.wobble(t, 69)
    phase = s.phase(pitch)
    low = s.phase(pitch * (.493 + .02 * s.wobble(t, 7)))
    wind = s.fog(t, 530, 1.27) + .29 * s.fog(t, 2540, .76)
    pulse = np.maximum(0, np.cos(phase)) ** (12 if bull else 7)
    pulse *= 1 + .53 * np.sin(low) + .23 * s.wobble(t, 97)
    source = pulse * (3.1 + wind) + wind * (.19 if bull else .57)
    closed = s.filter_bank(source, [(128, .38, 1.3), (349, .23, 1), (650, .18, .45)])
    opened = s.filter_bank(source, [(234 if bull else 159, .31, 1.3),
                                    (546 if bull else 415, .26, 1.1),
                                    (877, .18, .74), (1655, .19, .34), (3020, .22, .17)])
    throat = s.unit(closed + jaw * (opened - closed))
    grit = .19 * np.sin(phase) if bull else .28 * s.fog(t, 195, .61)
    voice = np.tanh(.79 * throat + grit + .32 * np.sin(low)) + .044 * wind
    voice *= np.sin(np.pi * u ** .76) ** .91 * (1 + .089 * s.wobble(t, 22))
    pan = start + (end - start) * u
    for side in (-1, 1):
        s.place(frame, voice * np.sqrt((1 + side * pan) * .5), gain, side)


def score():
    s.atmosphere()
    # A descending bass motif. Keep a mono centre for the lowest octave.
    for f, note, strength in [(1, 55, .7), (28, 51.91, .61), (49, 49, .66),
                              (66, 43.65, .92), (81, 36.71, 1), (115, 41.2, .57),
                              (134, 43.65, .64), (146, 36.71, 1), (161, 49, .68),
                              (182, 51.91, .75), (196, 36.71, 1), (211, 36.71, .77)]:
        t = s.clock(1.42)
        theta = s.phase(note * (1 + .089 * np.exp(-t * 12)))
        brass = np.tanh(1.43 * np.sin(theta) + .41 * np.sin(2 * theta))
        s.place(f, brass * s.shape(t, .034, .41), .052 * strength)
    call(6, 1.34, False, .121, .48, .22)
    s.breath(30, .69, -.45, .033, False)
    s.grind(46, .45, .032, -.35)
    call(49, 1.08, True, .103, -.49, -.22)
    s.water(49, .65, -.39)
    for f, gain, pan in [(36, .15, .35), (56, .34, -.35), (62, .26, -.47),
                         (66, .34, -.33), (70, .46, -.37), (76, .49, -.18),
                         (114, .27, -.19), (127, .36, -.23), (134, .27, .32),
                         (156, .33, .42), (189, .36, .45), (194, .32, .21),
                         (206, .36, -.36), (215, .23, .23), (223, .18, -.4)]:
        s.strike(f, gain, pan, 1.37 if pan < 0 else .96, 'hoof' if pan < 0 else 'land')
        s.water(f, gain * 1.3, pan)
    call(87, 1.68, False, .102, .08, .31)
    call(107, 1.43, True, .104, -.12, -.25)
    for f, dur, pan in [(84, .61, .1), (99, .72, -.03), (123, .86, .08), (198, .38, -.17)]:
        s.grind(f, dur, .023, pan)
    call(166, 1.19, False, .154, .49, .14)
    s.breath(213, 1.05, -.38, .049, False)
    call(216, 1.02, False, .078, .21, .4)
    # A short intake of silence separates the charge from the contact.
    for f, gain, pan, pitch in [(81, 1.19, -.04, .93), (146, 1.06, .16, 1.14),
                                (196, 1.25, -.11, .84)]:
        s.rush(f, .47, .127, -1 if f == 196 else 1)
        stop = (f - 1) * s.SR // s.FPS
        s.bus[stop-3200:stop] *= np.linspace(1, .24, 3200)[:, None]
        s.bus[stop:stop+1400] *= np.linspace(.24, 1, 1400)[:, None]
        s.strike(f, gain, pan, pitch)
        s.water(f + .5, .85, pan)
        t = s.clock(.78)
        mass = np.sin(s.phase(33 + 61 * np.exp(-t * 21)))
        s.place(f + .37, mass * s.shape(t, .01, .25), .152)
        s.grind(f + .22, .17, .051, pan)
    for f, pan in [(161, .36), (211, -.35)]:
        s.strike(f, .82, pan, 1, 'land')
        s.water(f, 1.58, pan)
        s.grind(f + .2, .32, .034, pan)


def build():
    s.rng = np.random.default_rng(7216)
    s.bus.fill(0)
    score()
    mix = s.bus.copy()
    # Reflections across the wet floor and a short diffuse return.
    for delay, gain in [(.026, .127), (.049, .091), (.078, .071), (.104, .044)]:
        offset = round(delay * s.SR)
        mix[offset:] += gain * s.bus[:-offset, ::-1]
    t = s.clock(1)
    for side in (0, 1):
        reverb = s.fog(t, 655, 1.46) * s.shape(t, .025, .21)
        reverb *= .149 / np.linalg.norm(reverb)
        size = len(mix) + len(t)
        wet = np.fft.rfft(reverb, size) * np.fft.rfft(s.bus[:, side], size)
        mix[:, side] += np.fft.irfft(wet, size)[:len(mix)]
    mix[:480] *= np.linspace(0, 1, 480)[:, None]
    mix[-14400:] *= np.linspace(1, 0, 14400)[:, None]
    out = .92 * np.tanh(2.03 * mix)
    target = Path(__file__).resolve().parents[1] / 'Eclipse' / 'score.wav'
    target.parent.mkdir(exist_ok=True)
    with wave.open(str(target), 'wb') as fp:
        fp.setparams((2, 2, s.SR, len(out), 'NONE', 'PCM'))
        fp.writeframes(np.rint(out * 32767).astype('<i2').tobytes())
    return target


if __name__ == '__main__':
    print(build())
