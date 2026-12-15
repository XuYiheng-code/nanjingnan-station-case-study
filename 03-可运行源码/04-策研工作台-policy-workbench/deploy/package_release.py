"""Create a release and public source archive without credentials or runtime data."""
from __future__ import annotations

import argparse
from pathlib import Path
import tarfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EXCLUDED = {'.git', '.env', '.venv', 'node_modules', '__pycache__', '.pytest_cache', 'uploads', 'log', 'logs', '.DS_Store'}
SOURCE_PATHS = ['backend', 'frontend/src', 'frontend/public', 'frontend/index.html', 'frontend/package.json', 'frontend/package-lock.json', 'frontend/vite.config.js', 'locales', 'deploy', 'docs', 'qa/general-policy-demo.md', 'qa/general-method-demo.md', 'qa/verify_pipeline.py', 'qa/verify_case_ontology_real.py', 'qa/verify_graph_attributes_real.py', 'qa/reuse_verified_profiles.py', 'qa/audit_report_evidence.py', 'qa/review_saved_report.py', 'qa/verify_policy_workflow_real.py', 'qa/build_nanjing_extended.py', 'qa/verify_case_analysis_real.py', 'qa/check_policy_ui_real.py', 'LICENSE', 'README.md', 'README-ZH.md', 'package.json', 'package-lock.json']
SOURCE_PATHS.append('qa/review_nanjing_graph.py')
SOURCE_PATHS.append('qa/review_nanjing_semantics.py')
SOURCE_PATHS.append('qa/review_nanjing_office_actor.py')
SOURCE_PATHS += ['qa/verify_project_knowledge_api.py', 'frontend/qa/check-knowledge-graph.mjs',
                 'frontend/qa/check-knowledge-graph-ui.cjs', 'frontend/qa/knowledge-graph-harness.html',
                 'frontend/qa/verify-research-connections.cjs']
RELEASE_PATHS = ['backend', 'frontend/dist', 'locales', 'deploy', 'LICENSE']


def excluded(name: str) -> bool:
    parts = Path(name).parts
    return bool(EXCLUDED.intersection(parts)) or any(part.startswith('.env') for part in parts) or name.endswith(('.pyc', 'source.tar.gz'))


def write_archive(path: Path, paths: list[str], source_zip: Path | None = None) -> None:
    def clean(info: tarfile.TarInfo) -> tarfile.TarInfo | None:
        parts = Path(info.name).parts
        if excluded(info.name) or info.issym() or info.islnk():
            return None
        if info.name.endswith(('.pyc', '.env')) or info.name.endswith('source.tar.gz'):
            return None
        if info.name.startswith('backend/') and '/tests/' in info.name:
            # Tests are included in source archive, but never require live data.
            if 'fixtures/private' in info.name:
                return None
        info.uid = info.gid = 0
        info.uname = info.gname = ''
        return info
    with tarfile.open(path, 'w:gz') as archive:
        for relative in paths:
            target = ROOT / relative
            if target.exists():
                archive.add(target, arcname=relative, filter=clean)
        if source_zip:
            archive.add(source_zip, arcname='source.zip', filter=clean)
            # The code bind mount is read-only. Docker needs this empty mount
            # point to exist before mounting the separate persistent log volume.
            log_dir = tarfile.TarInfo('backend/logs')
            log_dir.type = tarfile.DIRTYPE
            log_dir.mode = 0o755
            log_dir.uid = log_dir.gid = 0
            log_dir.uname = log_dir.gname = ''
            archive.addfile(log_dir)


def write_source_zip(path: Path) -> None:
    with zipfile.ZipFile(path, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
        for relative in SOURCE_PATHS:
            target = ROOT / relative
            candidates = target.rglob('*') if target.is_dir() else [target]
            for file in candidates:
                name = file.relative_to(ROOT)
                if not file.is_file() or file.is_symlink() or excluded(name.as_posix()):
                    continue
                if name.as_posix().endswith(('.pyc', '.env', 'source.zip', 'source.tar.gz')):
                    continue
                archive.write(file, arcname=name.as_posix())


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if not (ROOT / 'frontend/dist/index.html').exists():
        raise SystemExit('Build frontend/dist before packaging a release')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    source = args.output.with_name(args.output.name.removesuffix('.tar.gz') + '-source.zip')
    write_source_zip(source)
    write_archive(args.output, RELEASE_PATHS, source_zip=source)
    with tarfile.open(args.output, 'r:gz') as archive:
        for entry in archive.getnames():
            if entry == 'backend/logs':
                assert archive.getmember(entry).isdir()
                continue
            assert not EXCLUDED.intersection(Path(entry).parts), entry
    print(f'Release: {args.output}')
    print(f'Source: {source}')


if __name__ == '__main__':
    main()
