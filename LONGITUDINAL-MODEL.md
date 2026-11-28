# OASIS-2 longitudinal research model

A third trained model, offered under **Memory Test → Dementia rating research (clinical + optional MRI)**. It uses the OASIS-2 longitudinal dataset (`dementia_dataset.csv`, 373 MRI sessions from 150 people aged 60–98). It runs on the server through `/api/longitudinal-assessment`. Results are saved with the other research results in `cognitiveTests` and appear in Progress for the patient and linked caregivers.

## What it predicts

The target is the **Clinical Dementia Rating (CDR) at the same visit**, CDR 0 versus CDR 0.5 or higher. The dataset's `Group` column is not used as the label. It is a study grouping over time, and "Converted" participants were rated CDR 0 at some visits, so it does not describe the visit being measured. CDR 0.5, 1 and 2 are combined, so the model cannot grade severity. It does not predict future decline.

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
- **Holdout split:** a fixed 75/25 split by participant (seed 42), stratified by whether the person was ever rated CDR ≥ 0.5. All of a person's visits stay on one side.
- **Tuning:** four-fold `StratifiedGroupKFold` within the training participants chooses C for a class-balanced logistic regression.
- **Why logistic regression:** in grouped cross-validation it beat random forest for every target and feature set that was tried.

Holdout: 89 visits from 38 participants never seen in training.

| Variant | Accuracy | Balanced accuracy | ROC AUC | Sensitivity | Specificity |
| --- | --- | --- | --- | --- | --- |
| clinical | 86.5% | 86.3% | 0.913 | 82.9% | 89.6% |
| clinical + MRI | 82.0% | 82.1% | 0.910 | 82.9% | 81.3% |

On this small holdout the MRI volumetrics did not improve accuracy. In cross-validation they gave a slight AUC gain. Both variants are kept and the numbers are reported as measured. Repeated visits of the same person are correlated, so these figures carry wide uncertainty. There is no external, prospective, or clinical validation. Do not use outputs for medical or care decisions.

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
