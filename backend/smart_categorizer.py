"""
LensFlow smart categorization.

Sorts every photo into gallery-style albums (selfies, group photos,
landscapes, pets, food, ...). It reuses models that culling_engine.py
already loads, so nothing new is downloaded:

  * MediaPipe face detector -> face count and face size (people categories)
  * OpenCLIP ViT-L-14       -> zero-shot scene recognition from text prompts

To add or change an album, edit SCENE_CATEGORIES below. Nothing needs to be
retrained. Add the same key to CATEGORY_META in src/lib/photoCategories.js so
the frontend knows its label and icon.
"""

import open_clip
import torch
from PIL import Image

from culling_engine import DEVICE, clip_model, clip_preprocess, detect_faces

# ============================================================
# Configuration (starting values: tune on your own photos)
# ============================================================
CATEGORY_CONFIG = {
    # Face filtering
    "min_face_confidence": 0.55,
    "min_face_area_ratio": 0.0002,

    # Selfie detection
    "selfie_min_face_ratio": 0.045,
    "selfie_probability": 0.68,

    # Scene categorization
    "primary_min_probability": 0.38,
    "tag_min_probability": 0.22,
    "max_tags": 4,

    # CLIP scoring
    "temperature": 100.0,
}

# People categories come from face detection (see categorize_photo):
#   3+ faces -> group, 2 faces -> pair, 1 face -> selfie or portrait.
# Everything below is scene recognition through CLIP text prompts.
SCENE_CATEGORIES = {
    "people": [
        "a photo of people",
        "a candid photo of a person seen from behind",
        "a crowd of people at an event",
    ],
    "landscape": [
        "a landscape photo of mountains, hills or open fields",
        "a scenic view of nature",
        "a beach or ocean seascape",
        "a sunset or sunrise over the horizon",
    ],
    "plants": [
        "a close-up photo of flowers",
        "a photo of plants and green leaves",
        "a garden with trees and greenery",
    ],
    "animals": [
        "a photo of a dog",
        "a photo of a cat",
        "a photo of a pet animal",
        "a photo of a bird or wildlife",
    ],
    "food": [
        "a photo of food on a plate",
        "a photo of a meal on a table",
        "a photo of a cake or dessert",
        "a photo of drinks",
    ],
    "architecture": [
        "a photo of a building exterior",
        "a photo of city streets and architecture",
        "a photo of the interior of a room or venue",
    ],
    "vehicles": [
        "a photo of a car",
        "a photo of a motorcycle or bicycle",
        "a photo of a boat, airplane or train",
    ],
    "night": [
        "a photo taken at night with city lights",
        "a dark low-light night photo",
    ],
    "documents": [
        "a screenshot of a phone screen",
        "a photo of a document or printed text",
        "a photo of a poster or sign with writing",
    ],
}

PERSON_STYLES = {
    "selfie": [
        "a selfie taken with a phone held at arm's length",
        "a close-up selfie of a person looking at the camera",
    ],
    "portrait": [
        "a professional portrait photo of a person",
        "a photo of a person taken by another photographer",
    ],
}

# ============================================================
# Text embeddings (computed once at startup)
# ============================================================
_tokenizer = open_clip.get_tokenizer("ViT-L-14")


def _build_text_bank(spec):
    """Average each label's prompt embeddings into one normalized vector."""
    keys = list(spec.keys())
    vectors = []
    with torch.no_grad():
        for key in keys:
            tokens = _tokenizer(spec[key]).to(DEVICE)
            embedding = clip_model.encode_text(tokens).float()
            embedding = embedding / embedding.norm(dim=-1, keepdim=True)
            mean = embedding.mean(dim=0)
            vectors.append(mean / mean.norm())
    return keys, torch.stack(vectors)


print("START: building category text embeddings")
_SCENE_BANK = _build_text_bank(SCENE_CATEGORIES)
_PERSON_BANK = _build_text_bank(PERSON_STYLES)
print("DONE: category text embeddings")


# ============================================================
# Helpers
# ============================================================
def _clip_image_embedding(image_path):
    image = Image.open(image_path).convert("RGB")
    tensor = clip_preprocess(image).unsqueeze(0).to(DEVICE)
    with torch.no_grad():
        embedding = clip_model.encode_image(tensor).float()
        embedding = embedding / embedding.norm(dim=-1, keepdim=True)
    return embedding


def _classify(image_embedding, bank):
    """Return {label: probability} for one image against a text bank."""
    keys, text_embeddings = bank
    with torch.no_grad():
        logits = CATEGORY_CONFIG["temperature"] * image_embedding @ text_embeddings.T
        probabilities = logits.softmax(dim=-1).squeeze(0).cpu().tolist()
    return dict(zip(keys, probabilities))


def _face_stats(image_path):
    """Count confident faces and return the largest face's share of the image."""
    with Image.open(image_path) as image:
        width, height = image.size
    image_area = float(width * height) or 1.0

    ratios = []
    for face in detect_faces(image_path):
        ratio = (face["width"] * face["height"]) / image_area
        if (
            face["confidence"] >= CATEGORY_CONFIG["min_face_confidence"]
            and ratio >= CATEGORY_CONFIG["min_face_area_ratio"]
        ):
            ratios.append(ratio)

    return len(ratios), (max(ratios) if ratios else 0.0)


# ============================================================
# Public API
# ============================================================
def categorize_photo(image_path):
    """
    Categorize one photo.

    Returns:
        dict with
          category: primary album key (e.g. "group")
          tags:     every album the photo belongs to, primary first
          face_count, largest_face_ratio, scores (top CLIP scene scores)
    """
    config = CATEGORY_CONFIG

    embedding = _clip_image_embedding(image_path)
    scene = _classify(embedding, _SCENE_BANK)
    face_count, largest_face_ratio = _face_stats(image_path)

    if face_count >= 3:
        primary = "group"
    elif face_count == 2:
        primary = "pair"
    elif face_count == 1:
        style = _classify(embedding, _PERSON_BANK)
        is_selfie = (
            style["selfie"] >= config["selfie_probability"]
            and largest_face_ratio >= config["selfie_min_face_ratio"]
        )
        primary = "selfie" if is_selfie else "portrait"
    else:
        top_key, top_probability = max(scene.items(), key=lambda item: item[1])
        primary = (
            top_key
            if top_probability >= config["primary_min_probability"]
            else "other"
        )

    # A photo can sit in several albums, like a phone gallery.
    ranked = sorted(scene.items(), key=lambda item: item[1], reverse=True)
    tags = [primary]
    for key, probability in ranked:
        if key == primary or probability < config["tag_min_probability"]:
            continue
        if key == "people" and face_count > 0:
            continue  # faces already say it has people
        tags.append(key)
        if len(tags) >= config["max_tags"]:
            break

    return {
        "category": primary,
        "tags": tags,
        "face_count": face_count,
        "largest_face_ratio": round(largest_face_ratio, 4),
        "scores": {key: round(value, 3) for key, value in ranked[:5]},
    }