"""Centralized configuration for model output indices.

The tuple position is the model output index. This mapping is based on the
original training class order supplied for this model. It could not be embedded
or independently verified from the .keras archive metadata, so verify it against
the original training pipeline/data generator before treating predictions as final.
"""

CLASS_NAMES = (
    "Corn___Common_Rust",
    "Corn___Gray_Leaf_Spot",
    "Corn___Healthy",
    "Corn___Leaf_Blight",
    "Potato___Early_Blight",
    "Potato___Healthy",
    "Potato___Late_Blight",
    "Rice___Brown_Spot",
    "Rice___Healthy",
    "Rice___Hispa",
    "Rice___Leaf_Blast",
    "Wheat___Brown_Rust",
    "Wheat___Healthy",
    "Wheat___Yellow_Rust",
)
