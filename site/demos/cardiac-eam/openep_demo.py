"""Load the second OpenEP example and vary the LAT display cutoff.

Use Python 3.11 and the OpenEP-Py source snapshot at
https://github.com/openep/openep-py/tree/367fd7c083d0b263e55865e05345e44a33f7b9ca
This uses the bundled, converted MATLAB file. No patient data are uploaded.
"""
import numpy as np
import openep
from openep._datasets.openep_datasets import DATASET_2

case = openep.load_openep_mat(DATASET_2)
print("XYZ rows, triangles:", len(case.points), len(case.indices))
print("Vertices referenced by triangles:", np.unique(case.indices).size)
print("Bipolar electrograms x samples:", case.electric.bipolar_egm.egm.shape)
print("In-window annotations:", openep.case.get_mapping_points_within_woi(case, buffer=0).sum())
for cutoff in (5, 10, 15):
    lat = openep.case.interpolate_activation_time_onto_surface(case, max_distance=cutoff)
    print("Cutoff, vertices with estimated LAT:", cutoff, np.isfinite(lat).sum())
