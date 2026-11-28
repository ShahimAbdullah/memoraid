# Documented MMSE model

A second trained model is connected to Memory Test through the documented-MMSE questionnaire. It uses age, education, and a professionally documented MMSE score. See [model card and reproduction instructions](../COGNITIVE-MODEL.md). The Python pipeline is `output/cognitive/cognitive-model.joblib`; deployable weights are `../public/models/cognitive-model.json`. It achieved 66% accuracy and 57.9% balanced accuracy on 50 held-out participants and has no clinical validation.

# MRI research model

The separate MRI Research page runs a trained linear SVM in the web app and Android shell. It accepts de-identified 2D MRI images, not memory-test answers. It has no clinical validation.

## Data source

- [Reference notebook](https://www.kaggle.com/code/jeongwoopark/alzheimer-detection-and-classification-98-7-acc), Apache 2.0.
- [User-approved public re-upload](https://www.kaggle.com/datasets/rajmohan096/alzheimer-mri-preprocessed-dataset), CC0 Public Domain per its Kaggle metadata. The original dataset was inaccessible.
- Archive SHA256: `8f24c6d593528f8fc6c69540388f177cc1fc92f05237401aa6b33783b8470df5`.
- 6,400 images: Non_Demented 3,200; Very_Mild_Demented 2,240; Mild_Demented 896; Moderate_Demented 64.

The model follows the notebook's linear-SVM approach with a CPU-friendly 64x64 input. It does not reproduce the notebook's reported 98.7% accuracy or CNN procedure.

## Reproduce training

Run from the project root with the archive at `ai/data/alzheimer-mri-reupload.zip`:

```powershell
.venv/Scripts/python.exe -m pip install -r ai/requirements.txt
.venv/Scripts/python.exe ai/train_mri.py
```

Exact decoded duplicates are grouped before splitting (none found). Fixed stratified image partitions contain 4,096 training, 1,024 validation, and 1,280 test images. Scaling and parameter selection use training/validation only. Validation balanced accuracy selected C=0.01; the final classifier is refitted on training+validation before one holdout evaluation.

| Holdout metric | Result |
| --- | --- |
| Accuracy | 93.5156% |
| Balanced accuracy | 93.1310% |
| Macro F1 | 0.941044 |
| Test images | 1,280 |
| Python/portable prediction agreement | 100% |

`output/mri/` contains `mri-linear-svm.joblib`, JSON weights, metrics, provenance metadata, split manifest, and parity fixtures. `../public/models/mri-model.json` is the deployable artifact with metrics and provenance. Scaling is folded into the weights. Browser preprocessing matches Python's nearest-sampled RGB luminance. Tests compare preprocessing hashes and class predictions against saved Python fixtures. Model margins are not calibrated probabilities.

## Limits and privacy

Patient IDs are unavailable. Related slices may cross partitions, so image-level metrics may overstate generalization. The smallest test class has only 13 images. No patient-level holdout, external validation, calibration, or clinical evaluation has been performed. Arbitrary images will also receive a category. Do not use this output for medical decisions.

MRI images are processed on the device and never uploaded or saved to patient history. Android requires the version 1.0.2 or newer APK to select images. Memory assessment results remain separate.

## Assessment-data research

The separate `train.py` baseline accepts an authorized CSV with `patient_id,memory,attention,orientation,reaction_ms,stage`. Stages must come from a clinical reference standard, never app score thresholds. It groups participants before splitting and is not connected to patient results. No model using those four exercise features has been trained; the connected documented-MMSE model uses a different input contract.
# OASIS-2 longitudinal model

`train_longitudinal.py` trains a logistic-regression classifier on the OASIS-2 longitudinal CSV (`data/oasis_longitudinal.csv`), predicting Demented vs Nondemented at a visit (Group column; Converted labelled by CDR at that visit) from sex, age, education years and documented MMSE, with an optional eTIV/nWBV MRI variant. Participant-level holdout accuracy: 83.0% for both variants (balanced 81.5% clinical, 83.6% clinical + MRI) on 38 participants. See [model card](../LONGITUDINAL-MODEL.md). Deployable weights: `../public/models/longitudinal-model.json`.
