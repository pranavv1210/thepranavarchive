# Private image suggestions

Garment suggestions are optional. Select **Enable local recognition** to download the pinned, quantized MobileCLIP model (about 55 MiB on first use). The model runs in a browser worker; it compares each selected photo with clothing and attribute descriptions. Tokenized text descriptions are computed once per worker. Conservative cosine-similarity and separation thresholds leave uncertain category and attribute fields blank; similarity values are not calibrated probabilities. Photos are not sent to an AI service. The model download comes from Hugging Face and requires a connection the first time; browser storage may be cleared, so a later download can be needed.

Image resizing and color sampling happen on-device before the user chooses to archive a piece. Photos are uploaded only through the app's normal, protected archive save flow. Recognition suggestions are editable and are never saved until reviewed and submitted. A failed or uncertain analysis does not prevent manual entry or saving.

MobileCLIP is a general image/text matching model, not a wardrobe-specific classifier. Category, pattern, style, season, occasion, and material suggestions can be wrong; low-confidence results are left blank. Color suggestions use a small central crop, border-color weighting, and a skin-tone exclusion heuristic. This is not garment segmentation: backgrounds, lighting, skin-like fabric colors, and multicolor pieces can produce incomplete or incorrect results. Review and correct the colors in the form.

The model files are `Xenova/mobileclip_s0` at revision `757d59c9c6870a76a4b0306f05f5061bca15c39f`. The model repository identifies its license as `other` and provides Apple's ML-MobileCLIP license and acknowledgements. Review that license before redistribution or commercial use: [model files and license](https://huggingface.co/Xenova/mobileclip_s0/tree/757d59c9c6870a76a4b0306f05f5061bca15c39f).

## Android and offline behavior

The Android WebView uses the same on-device worker and browser model cache. Allow internet access for the initial model download. Recognition can work offline after the model remains cached, but browser storage eviction may require reconnecting. The archive itself still requires its configured protected server for wardrobe reads, uploads, and synchronization.
