# Documented MMSE cognitive research model

The Memory Test entry now offers a documented-MMSE questionnaire and the existing ten-question exercise. The questionnaire calls the trained model through `/api/cognitive-assessment`; it is not a score-threshold rule. Research results are saved in `cognitiveTests`, separately from exercise scores, and appear in Progress for the patient and linked caregivers.

## Inputs and categories

Inputs exactly match the training fields: age at the professional MMSE assessment (`Age`), education category (`Educ` 1–5), and documented MMSE total (`MMSE`, out of 30). The app does not administer MMSE or convert its exercise scores into MMSE totals. Users must confirm the score came from a professional assessment.

The model covers ages 60–96 and observed MMSE scores 14–30. It declines to classify other values. This does not restrict registration or memory exercises at any age.

Categories are CDR 0 (no dementia category), CDR 0.5 (very mild), and CDR 1–2 (mild or moderate combined). Only two moderate cases were available, so a separate moderate classifier would not be meaningfully evaluable. There are no severe cases. The output is an experimental training-data category, not a person's diagnosis or established clinical stage.

## Data and provenance

- [Kaggle OASIS listing](https://www.kaggle.com/datasets/jboysen/mri-and-alzheimers).
- [OASIS-1 original authors and data](https://sites.wustl.edu/oasisbrains/home/oasis-1/).
- [Original clinical spreadsheet](https://bpb-us-e2.wpmucdn.com/sites.wustl.edu/dist/6/4383/files/2024/04/oasis_cross-sectional-5708aa0a98d82080.xlsx).
- [Field definitions and CDR labels](https://bpb-us-e2.wpmucdn.com/sites.wustl.edu/dist/6/4383/files/2024/03/oasis_cross-sectional_facts-bcc7a002dfb104f4.pdf).

Kaggle's download API returned 404. The original authors' public spreadsheet was downloaded instead, without claiming it was downloaded from Kaggle. Its SHA256 is `e603a8fd45e10acd83371291784bcc2d7d4f183e58fc5fae724b3f62753c54d9`. The CSV conversion, source URLs, and hash are recorded in `ai/data/oasis-source.json` and the exported model metadata.

Data were provided by OASIS-1: principal investigators D. Marcus, R. Buckner, J. Csernansky, J. Morris; P50 AG05681, P01 AG03991, P01 AG026276, R01 AG021910, P20 MH071616, U24 RR021382. Reference: Marcus et al., Journal of Cognitive Neuroscience 19, 1498–1507 (2007), doi:10.1162/jocn.2007.19.9.1498.

## Training and measured performance

Missing input/label rows are removed. Repeated visits are collapsed to the first complete visit per participant; one participant cannot appear on both sides of a split. Filtering to ages 60–96 leaves 198 participants: 98 CDR 0, 70 CDR 0.5, 28 CDR 1, and 2 CDR 2. CDR 1 and 2 are combined before fitting.

A fixed stratified split uses 148 training participants and 50 holdout participants, seed 42. Four-fold cross-validation inside the training partition chooses regularization from C = 0.01, 0.1, 1, 10 by balanced accuracy. Scaling is fitted within each training fold. The final class-balanced logistic regression uses C=10 and is fitted only on training participants, not the holdout. No labels are generated from MMSE cutoffs.

| Holdout measure | Result |
| --- | --- |
| Accuracy | 66.0% |
| Balanced accuracy | 57.9153% |
| Macro F1 | 0.567677 |
| Holdout participants | 50 |
| No dementia / very mild / mild-or-moderate supports | 25 / 18 / 7 |

These modest results from a small, single-site cohort are not diagnostic performance. No external, prospective, pediatric, cross-cultural, or clinical validation has been performed. Model margins are not displayed as disease probabilities. Do not use outputs for medical or care decisions.

## Reproduce and deploy

```powershell
.venv/Scripts/python.exe ai/download_oasis.py
.venv/Scripts/python.exe ai/train_cognitive.py
```

Saved Python pipeline: `ai/output/cognitive/cognitive-model.joblib`. Deployment weights and metadata: `public/models/cognitive-model.json`. The Node server uses the shared inference code in `public/cognitive-inference.js`. Docker includes the public model and inference file. Restart the Node server after changing model weights. Android uses the same authenticated API and web interface.

Tests compare all 50 Python holdout predictions and margins to JavaScript, reject undocumented/out-of-cohort inputs, enforce patient permissions, verify persistence through restart, and exercise the questionnaire/result/history UI. The old memory exercise and MRI model remain separate inputs and outputs.