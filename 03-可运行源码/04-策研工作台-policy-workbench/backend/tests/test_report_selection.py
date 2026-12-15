"""Saved report selection never calls a model or changes a live run."""
import pytest
from app.services.report_agent import Report, ReportManager, ReportStatus
from app.services.simulation_runner import SimulationRunner
from types import SimpleNamespace

SIM = 'sim_aaaaaaaaaaaa'


def save(identity, status, created, completed='', simulation=SIM):
    value = Report(report_id='report_' + identity * 12, simulation_id=simulation,
                   graph_id='rungraph_aaaaaaaaaaaa', simulation_requirement='匿名研究',
                   status=status, created_at=created, completed_at=completed,
                   markdown_content='已保存报告：' + identity)
    ReportManager.save_report(value)
    return value


@pytest.fixture(autouse=True)
def no_run(monkeypatch):
    monkeypatch.setattr(SimulationRunner, 'get_run_state', lambda _: None)


def test_failed_first_attempt_does_not_hide_completed_retry():
    save('a', ReportStatus.FAILED, '2026-10-11T08:00:00')
    completed = save('b', ReportStatus.COMPLETED, '2026-10-11T09:00:00', '2026-10-11T09:15:00')
    assert ReportManager.get_report_by_simulation(SIM).report_id == completed.report_id


def test_newest_completed_report_is_selected_independent_of_directory_order(monkeypatch):
    new = save('a', ReportStatus.COMPLETED, '2026-10-11T10:00:00', '2026-10-11T10:15:00')
    old = save('b', ReportStatus.COMPLETED, '2026-10-11T09:00:00', '2026-10-11T11:00:00')
    other = save('c', ReportStatus.COMPLETED, '2026-10-11T12:00:00', simulation='sim_bbbbbbbbbbbb')
    from app.services import report_agent
    monkeypatch.setattr(report_agent.os, 'listdir', lambda _: [other.report_id, old.report_id, new.report_id])
    result = ReportManager.get_report_by_simulation(SIM)
    assert result.report_id == new.report_id and result.markdown_content == new.markdown_content


def test_latest_state_returned_when_no_attempt_has_completed():
    save('a', ReportStatus.FAILED, '2026-10-11T09:00:00')
    latest = save('b', ReportStatus.GENERATING, '2026-10-11T10:00:00')
    assert ReportManager.get_report_by_simulation(SIM).report_id == latest.report_id


def test_failed_regeneration_does_not_replace_same_run_completed_content():
    good = save('a', ReportStatus.COMPLETED, '2026-10-11T09:00:00', '2026-10-11T09:10:00')
    save('b', ReportStatus.FAILED, '2026-10-11T10:00:00')
    assert ReportManager.get_report_by_simulation(SIM).report_id == good.report_id


def test_completion_dates_and_timezone_offsets_are_compared_chronologically():
    save('a', ReportStatus.COMPLETED, '2026-10-11T09:30:00+08:00')
    new = save('b', ReportStatus.COMPLETED, '2026-10-11T02:00:00Z')
    assert ReportManager.get_report_by_simulation(SIM).report_id == new.report_id


def test_manual_simulation_rerun_invalidates_old_report_cache_but_preserves_history(monkeypatch):
    old = save('a', ReportStatus.COMPLETED, '2026-10-11T09:00:00', '2026-10-11T11:00:00')
    monkeypatch.setattr(SimulationRunner, 'get_run_state', lambda _: SimpleNamespace(started_at='2026-10-11T10:00:00'))
    assert ReportManager.get_report_by_simulation(SIM) is None
    assert ReportManager.get_report(old.report_id).markdown_content == old.markdown_content
    new = save('b', ReportStatus.COMPLETED, '2026-10-11T11:00:00', '2026-10-11T11:20:00')
    assert ReportManager.get_report_by_simulation(SIM).report_id == new.report_id


def test_unknown_creation_time_cannot_claim_to_cover_a_known_new_run(monkeypatch):
    save('a', ReportStatus.COMPLETED, '', '2026-10-11T11:00:00')
    monkeypatch.setattr(SimulationRunner, 'get_run_state', lambda _: SimpleNamespace(started_at='2026-10-11T10:00:00'))
    assert ReportManager.get_report_by_simulation(SIM) is None


def test_display_limit_does_not_hide_valid_success_after_many_failed_attempts(monkeypatch):
    success = Report(report_id='report_aaaaaaaaaaaa', simulation_id=SIM, graph_id='graph', simulation_requirement='匿名研究', status=ReportStatus.COMPLETED, created_at='2026-10-11T01:00:00')
    attempts = [Report(report_id=f'report_{n:012x}', simulation_id=SIM, graph_id='graph', simulation_requirement='匿名研究', status=ReportStatus.FAILED, created_at='2026-10-11T02:00:00') for n in range(60)]
    limits = []
    def listing(*, simulation_id, limit):
        assert simulation_id == SIM; limits.append(limit)
        return (attempts + [success])[:limit]
    monkeypatch.setattr(ReportManager, 'list_reports', listing)
    assert ReportManager.get_report_by_simulation(SIM).report_id == success.report_id
    assert limits == [None]
