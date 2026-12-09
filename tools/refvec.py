"""Regenerates every reference value used by the tests (requires scipy)."""
import hashlib
import math

from scipy.special import erfinv
from scipy.stats import norm


def bs(S, K, s, T, cp):
    v = s * math.sqrt(T)
    d1 = (math.log(S / K) + 0.5 * v * v) / v
    d2 = d1 - v
    return S * norm.cdf(d1) - K * norm.cdf(d2) if cp == "C" else K * norm.cdf(-d2) - S * norm.cdf(-d1)


def greeks(S, K, s, T, cp):
    v = s * math.sqrt(T)
    d1 = (math.log(S / K) + 0.5 * v * v) / v
    delta = norm.cdf(d1) if cp == "C" else norm.cdf(d1) - 1
    return delta, norm.pdf(d1) / (S * v), S * norm.pdf(d1) * math.sqrt(T), -S * norm.pdf(d1) * s / (2 * math.sqrt(T))


def uniform(h):
    # Same as optmath.UniformFromHash, including the clamp of the last bin.
    u = ((int.from_bytes(h[:8], "big") >> 11) + 0.5) / 2**53
    return min(u, 1 - 2**-53)


for S, K, s, T, cp in [(100, 100, .02, 6, "C"), (100, 105, .02, 12, "C"), (100, 95, .02, 24, "P"),
                       (112.5, 100, .03, 3, "C"), (87.2, 90, .02, 1, "P")]:
    print(cp, S, K, s, T, round(bs(S, K, s, T, cp), 10), [round(x, 10) for x in greeks(S, K, s, T, cp)])

PV = 50000
for cp, K, L, T in [("C", 100, 105, 12), ("C", 105, 110, 12), ("P", 100, 95, 12), ("P", 95, 90, 36), ("C", 100, 105, 3)]:
    sp = lambda s: bs(100, K, s, T, cp) - bs(100, L, s, T, cp)
    print(cp, K, L, T, sp(.02), sp(.022), sp(.018), math.ceil((sp(.022) + .01) * PV), math.floor((sp(.018) - .01) * PV))

chain = [hashlib.sha256(b"demo-seed").digest()]
for _ in range(3):
    chain.append(hashlib.sha256(chain[-1]).digest())
print("anchor", chain[3].hex())
S = 100.0
for r in [chain[2], chain[1], chain[0]]:
    u = uniform(hashlib.sha256(r + b"ALE").digest())
    z = math.sqrt(2) * erfinv(2 * u - 1)
    S *= math.exp(-0.5 * 0.02**2 + 0.02 * z)
    print(r.hex(), u, z, S)
