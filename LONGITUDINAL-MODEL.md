# OASIS-2 longitudinal research model

A third trained model, offered under **Memory Test → Demented or Nondemented (clinical + optional MRI)**. It uses the OASIS-2 longitudinal dataset (`dementia_dataset.csv`, 373 MRI sessions from 150 people aged 60–98). It runs on the server through `/api/longitudinal-assessment`. Results are saved with the other research results in `cognitiveTests` and appear in Progress for the patient and linked caregivers.

## What it predicts

**Demented vs Nondemented** at the visit, using the dataset's `Group` column as the label. "Converted" participants (nondemented at first, demented later) are labelled by their status at each visit: visits rated CDR 0 count as Nondemented and visits rated CDR 0.5 or higher count as Demented. This keeps the label describing the visit being measured. Very mild, mild and moderate dementia are combined, so the model cannot grade severity, and it does not predict future conversion.

Alternatives were compared with participant-grouped cross-validation. Counting every Converted visit as Demented scored 78% accuracy. Removing Converted people scored 84%, but only because the hard borderline cases were removed, so that figure would be overstated in real use. Per-visit status scored 80–81%.

## Inputs

| Variant | Inputs |
| --- | --- |
| `clinical` | Sex, age, years of education, documented MMSE |
| `clinical_mri` | The clinical inputs plus eTIV (cm³) and nWBV (0–1) from an MRI volumetric report |

The MRI variant is used only when both MRI values are given. The following are deliberately excluded:
- `CDR`: it is the label, so using it would leak the answer.
- `ASF`: it is derived from eTIV.
- `SES`: missing for 19 sessions and rarely known by users.

Inputs outside the ranges observed in training return HTTP 422 with no estimate.

## Training and measured performance

- **Rows used:** two sessions without MMSE were dropped, leaving 371 visits from 150 participants.
- **Holdout split:** a fixed 75/25 split by participant (seed 42), stratified by whether the person was ever labelled Demented. All of a person's visits stay on one side.
- **Tuning:** four-fold `StratifiedGroupKFold` within the training participants chooses C for a class-balanced logistic regression.
- **Why logistic regression:** in grouped cross-validation it beat random forest for every target and feature set that was tried.

Holdout: 94 visits from 38 participants never seen in training.

| Variant | Accuracy | Balanced accuracy | ROC AUC | Sensitivity | Specificity |
| --- | --- | --- | --- | --- | --- |
| clinical | 83.0% | 81.5% | 0.903 | 73.7% | 89.3% |
| clinical + MRI | 83.0% | 83.6% | 0.899 | 86.8% | 80.4% |

Adding the MRI volumetrics raised sensitivity (the share of Demented visits detected) from 73.7% to 86.8%, at the cost of lower specificity. Repeated visits of the same person are correlated, so these figures carry wide uncertainty. There is no external, prospective, or clinical validation. Do not use outputs for medical or care decisions.

## Reproduce and deploy

Place the dataset at `ai/data/oasis_longitudinal.csv`. The script checks SHA256 `00c4bccbe1c6e378b87c4c89f38a0f2d3f662f7b7f710fe2fa8ed1a3b62841a6`.

```powershell
.venv/Scripts/python.exe ai/train_longitudinal.py
```

The script writes these outputs:
- `public/models/longitudinal-model.json`: deployable weights, ranges, metrics and metadata.
- `ai/output/longitudinal/`: the joblib pipelines, metadata and split manifest.
- `tests/fixtures/longitudinal-parity.json`: the parity fixture used by the tests.

The inference code in `public/longitudinal-inference.js` is shared with the tests. Restart the Node server after retraining. `tests/longitudinal.test.mjs` checks the following:
- Every Python holdout prediction and margin matches the JavaScript output, for both variants.
- Invalid, partial-MRI and out-of-range inputs are rejected.
- Only patients can use the endpoint.
- Saved results persist after a restart.

The UI flow is covered in `tests/ui.test.mjs`.

Data: OASIS-2 Longitudinal, principal investigators D. Marcus, R. Buckner, J. Csernansky, J. Morris; P50 AG05681, P01 AG03991, P01 AG026276, R01 AG021910, P20 MH071616, U24 RR021382. Marcus et al., Journal of Cognitive Neuroscience 22, 2677–2684 (2010). [Official source](https://sites.wustl.edu/oasisbrains/home/oasis-2/).
