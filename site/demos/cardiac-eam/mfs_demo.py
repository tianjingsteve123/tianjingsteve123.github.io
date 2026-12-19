"""Noncontact potential mapping on concentric spheres. Synthetic data, NumPy only.
Run python3 mfs_demo.py, then compare demo(1e-4) with the default penalty.
Inspired by Meng et al. https://doi.org/10.3389/fphys.2022.873049"""
import numpy as np


def sphere(n):
    """Sample n nearly uniform directions on a Fibonacci sphere."""
    k = np.arange(n)
    z = 1 - 2 * (k + 0.5) / n
    phi = np.pi * (3 - np.sqrt(5)) * k
    rho = np.sqrt(1 - z**2)
    return np.column_stack((rho * np.cos(phi), rho * np.sin(phi), z))


def harmonic(points, degree):
    """Generate the analytic field independently of the inverse solver."""
    return ((points[:, 0] + 1j * points[:, 1]) ** degree).real


def kernel(points, sources):
    # Absorb the scale factor of the 3D Laplace kernel into the source coefficients.
    return 1 / np.linalg.norm(points[:, None, :] - sources, axis=2)


def rms(values):
    return np.sqrt(np.mean(values**2))


def demo(relative_lambda=1e-3):
    wall = sphere(1024)
    sources = 1.4 * sphere(196)
    directions = sphere(128)
    wall_matrix = kernel(wall, sources)
    noise = np.random.default_rng(2026).normal(size=len(directions))
    noise *= 0.01 / rms(noise)  # Use the same noise vector for each unit-RMS wall field.

    print("radius  degree  clean_RMS  wall_relative_L2")
    for radius in (0.50, 0.85):
        basket = radius * directions
        a = kernel(basket, sources)
        u, s, vt = np.linalg.svd(a, full_matrices=False)
        # Zero-order Tikhonov minimizes ||a q - b||² + λ² ||q||².
        lam = relative_lambda * s[0]
        weights = s / (s**2 + lam**2)
        for degree in (1, 6):
            field = harmonic(wall, degree)
            truth = field / rms(field)
            clean = harmonic(basket, degree) / rms(field)
            b = clean + noise
            q = vt.T @ (weights * (u.T @ b))
            estimate = wall_matrix @ q
            error = np.linalg.norm(estimate - truth) / np.linalg.norm(truth)
            print(f"{radius:6.2f}  {degree:6d}  {rms(clean):9.6f}  {error:16.4%}")


if __name__ == "__main__":
    demo()
