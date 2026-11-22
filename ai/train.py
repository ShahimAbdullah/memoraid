"""Research baseline only; this does not create a clinically validated model."""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

def main():
    import joblib
    import pandas as pd
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.metrics import balanced_accuracy_score, classification_report, confusion_matrix
    from sklearn.model_selection import GroupShuffleSplit

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--csv', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=Path('output'))
    args = parser.parse_args()
    features = ['memory', 'attention', 'orientation', 'reaction_ms']
    labels = ['Normal', 'Mild', 'Moderate', 'Severe']
    data = pd.read_csv(args.csv, dtype={'patient_id': str})
    required = ['patient_id', *features, 'stage']
    if any(c not in data for c in required):
        raise ValueError(f'Required columns: {required}')
    if data[required].isna().any().any():
        raise ValueError('Missing values are not allowed.')
    if set(data.stage) != set(labels):
        raise ValueError('The dataset must include all four clinically assigned classes.')
    for name in features:
        data[name] = pd.to_numeric(data[name], errors='raise')
        lo, hi = (80, 30000) if name == 'reaction_ms' else (0, 100)
        if not data[name].between(lo, hi).all():
            raise ValueError(f'{name} must be in [{lo}, {hi}].')
    if data.patient_id.str.strip().eq('').any() or data.patient_id.nunique() < 20:
        raise ValueError('At least 20 nonempty participant IDs are required for this baseline.')
    # Fixed split; do not optimize the test partition based on achieved accuracy.
    train, test = next(GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=42).split(data, groups=data.patient_id))
    if set(data.iloc[train].stage) != set(labels) or set(data.iloc[test].stage) != set(labels):
        raise ValueError('All four classes must be represented in the fixed train and holdout groups. Collect a larger representative dataset.')
    assert not set(data.iloc[train].patient_id) & set(data.iloc[test].patient_id)
    model = RandomForestClassifier(n_estimators=300, max_depth=8, min_samples_leaf=3, class_weight='balanced', random_state=42, n_jobs=-1)
    model.fit(data.iloc[train][features], data.iloc[train].stage)
    prediction = model.predict(data.iloc[test][features])
    metrics = {
        'balanced_accuracy': balanced_accuracy_score(data.iloc[test].stage, prediction),
        'classification_report': classification_report(data.iloc[test].stage, prediction, labels=labels, output_dict=True, zero_division=0),
        'confusion_matrix': confusion_matrix(data.iloc[test].stage, prediction, labels=labels).tolist(),
        'labels': labels,
        'train_participants': int(data.iloc[train].patient_id.nunique()),
        'holdout_participants': int(data.iloc[test].patient_id.nunique()),
    }
    args.output.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, args.output / 'research-baseline.joblib')
    (args.output / 'metrics.json').write_text(json.dumps(metrics, indent=2), encoding='utf-8')
    (args.output / 'metadata.json').write_text(json.dumps({
        'created_at': datetime.now(timezone.utc).isoformat(), 'features': features,
        'classes': labels, 'feature_contract': 'exercise-score-v1',
        'clinically_validated': False, 'intended_use': 'research-only',
    }, indent=2), encoding='utf-8')
    print(json.dumps(metrics, indent=2))
    print('Research baseline saved. Clinical validation has NOT been performed.')

if __name__ == '__main__':
    main()
