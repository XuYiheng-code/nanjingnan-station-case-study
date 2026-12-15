"""Read deployment checkpoints without importing the app or disclosing inputs.

Python 3.6-compatible so this can run on the current host outside the container.
Exit 2 means active work; exit 3 means unreadable checkpoints need inspection.
"""
import argparse
import json
import sqlite3
from pathlib import Path

ACTIVE = {'running', 'queued', 'starting', 'paused', 'stopping', 'cancelling',
          'generating', 'planning', 'preparing', 'graph_building', 'processing'}
PATTERNS = ['workbench/tasks/*.json', 'workbench/policy_workflows/workflow_*.json',
            'projects/*/project.json', 'simulations/*/state.json',
            'simulations/*/run_state.json', 'reports/*/meta.json']


def inspect(root):
    active, errors = [], []
    for pattern in PATTERNS:
        for path in root.glob(pattern):
            name = str(path.relative_to(root))
            try:
                record = json.loads(path.read_text())
                status = record.get('runner_status', record.get('status'))
                if status in ACTIVE:
                    active.append({'path': name, 'status': status})
            except (OSError, ValueError, AttributeError):
                errors.append(name)
    database = root / 'graph.sqlite3'
    if database.exists():
        try:
            with sqlite3.connect(database.as_uri() + '?mode=ro', uri=True, timeout=5) as connection:
                for identifier, body in connection.execute("SELECT id,body FROM objects WHERE kind='batch'"):
                    record = json.loads(body)
                    if record.get('status') in ACTIVE:
                        active.append({'path': 'graph.sqlite3:batch:' + identifier, 'status': record['status']})
        except (sqlite3.Error, OSError, ValueError, AttributeError):
            errors.append('graph.sqlite3:batch-check')
    return {'active_records': active, 'active_count': len(active), 'checkpoint_errors': errors}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--data', type=Path, required=True)
    args = parser.parse_args()
    root = args.data.resolve()
    if not root.is_dir():
        raise SystemExit('Data directory does not exist')
    result = inspect(root)
    print(json.dumps(result, ensure_ascii=False))
    raise SystemExit(3 if result['checkpoint_errors'] else 2 if result['active_count'] else 0)


if __name__ == '__main__':
    main()
