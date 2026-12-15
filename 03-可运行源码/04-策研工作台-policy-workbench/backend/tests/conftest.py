import pytest
from app.config import Config

@pytest.fixture(autouse=True)
def separate_graph_contracts(request,monkeypatch,tmp_path):
    monkeypatch.setenv('WORKBENCH_OPEN_ACCESS','false')
    # Isolate all persisted stores from the live research workspace.
    root=tmp_path/'uploads'
    monkeypatch.setattr(Config,'UPLOAD_FOLDER',str(root))
    monkeypatch.setattr(Config,'OASIS_SIMULATION_DATA_DIR',str(root/'simulations'))
    from app.models.project import ProjectManager
    from app.services.simulation_manager import SimulationManager
    from app.services.simulation_runner import SimulationRunner
    from app.services.report_agent import ReportManager
    monkeypatch.setattr(ProjectManager,'PROJECTS_DIR',str(root/'projects'))
    monkeypatch.setattr(SimulationManager,'SIMULATION_DATA_DIR',str(root/'simulations'))
    monkeypatch.setattr(SimulationRunner,'RUN_STATE_DIR',str(root/'simulations'))
    monkeypatch.setattr(ReportManager,'REPORTS_DIR',str(root/'reports'))
    if request.node.path.name != 'test_workbench.py':
        monkeypatch.setattr(Config,'GRAPH_BACKEND','zep')
        monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED','false')
