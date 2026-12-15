"""
OASIS模拟管理器
管理Twitter和Reddit双平台并行模拟
使用预设脚本 + LLM智能生成配置参数
"""

import os
import json
import shutil
from typing import Dict, Any, List, Optional
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum

from ..config import Config
from ..utils.logger import get_logger
from .zep_entity_reader import ZepEntityReader, FilteredEntities
from .oasis_profile_generator import OasisProfileGenerator, OasisAgentProfile, ProfileCheckpoint, _profile_hash
from .simulation_config_generator import SimulationConfigGenerator, SimulationParameters
from ..utils.locale import t

logger = get_logger('mirofish.simulation')


def _frozen_profile_graph_hash(graph_id):
    if Config.GRAPH_BACKEND != 'local':
        return None  # Cloud recovery still binds all enriched selected entities.
    from .local_graph import LocalGraphClient
    store = LocalGraphClient().graph.store
    return _profile_hash({'ontology': store.get('graph', graph_id).get('ontology'),
        **{kind: sorted(store.all(kind, graph_id), key=lambda item: item['uuid_'])
           for kind in ('episode', 'node', 'edge')}})


def _verify_unmodified_local_clone(base_id, run_id):
    """Legacy recovery is allowed only for an exact, unused local graph clone."""
    from collections import Counter
    from .local_graph import LocalGraphClient, remap_attribute_evidence
    if not base_id or base_id == run_id or not str(run_id).startswith('rungraph_'):
        raise ValueError('旧画像恢复需要独立冻结的运行图谱')
    store = LocalGraphClient().graph.store
    source_episodes = store.all('episode', base_id)
    cloned_episodes = store.all('episode', run_id)
    originals = {e['uuid_']: e for e in source_episodes}
    reverse = {}
    if len(source_episodes) != len(cloned_episodes) or not source_episodes:
        raise ValueError('冻结图谱已产生新记录；拒绝旧画像恢复')
    for episode in cloned_episodes:
        metadata = episode.get('metadata', {})
        original = metadata.get('original_episode_id')
        if (original not in originals or original in reverse.values() or
                metadata.get('source_graph_id') != base_id or episode.get('processed') is not True):
            raise ValueError('冻结图谱来源不完整；拒绝旧画像恢复')
        expected = dict(originals[original]); actual = dict(episode)
        actual['uuid_'] = original; actual['graph_id'] = base_id
        actual['metadata'] = {key: value for key, value in metadata.items()
                              if key not in ('original_episode_id', 'source_graph_id')}
        # A source project may itself be a public fork; cloning replaces these
        # two provenance keys, while all other source metadata must remain exact.
        actual['metadata'].update({key: expected.get('metadata', {})[key]
                                   for key in ('original_episode_id', 'source_graph_id')
                                   if key in expected.get('metadata', {})})
        if actual != expected:
            raise ValueError('冻结图谱材料已改变；拒绝旧画像恢复')
        reverse[episode['uuid_']] = original

    def node_keys(graph_id, mapping):
        result = {}
        for node in store.all('node', graph_id):
            value = {key: item for key, item in node.items() if key not in ('uuid_', 'graph_id')}
            value['attributes'] = remap_attribute_evidence(value.get('attributes', {}), mapping)
            result[node['uuid_']] = _profile_hash(value)
        return result

    source_nodes = node_keys(base_id, {})
    cloned_nodes = node_keys(run_id, reverse)
    if Counter(source_nodes.values()) != Counter(cloned_nodes.values()):
        raise ValueError('冻结图谱实体已改变；拒绝旧画像恢复')

    def edge_keys(graph_id, mapping, nodes):
        result = []
        for edge in store.all('edge', graph_id):
            value = {key: item for key, item in edge.items() if key not in ('uuid_', 'graph_id')}
            value['attributes'] = remap_attribute_evidence(value.get('attributes', {}), mapping)
            value['episodes'] = [mapping.get(item, item) for item in value.get('episodes', [])]
            for key in ('source_node_uuid', 'target_node_uuid'):
                if value.get(key) not in nodes:
                    raise ValueError('冻结图谱关联端点无效；拒绝旧画像恢复')
                value[key] = nodes[value[key]]
            result.append(_profile_hash(value))
        return Counter(result)
    if edge_keys(base_id, {}, source_nodes) != edge_keys(run_id, reverse, cloned_nodes):
        raise ValueError('冻结图谱关联已改变；拒绝旧画像恢复')
    if store.get('graph', base_id).get('ontology') != store.get('graph', run_id).get('ontology'):
        raise ValueError('冻结图谱本体已改变；拒绝旧画像恢复')


class SimulationStatus(str, Enum):
    """模拟状态"""
    CREATED = "created"
    PREPARING = "preparing"
    READY = "ready"
    RUNNING = "running"
    STOPPING = "stopping"
    PAUSED = "paused"
    STOPPED = "stopped"      # 模拟被手动停止
    COMPLETED = "completed"  # 模拟自然完成
    FAILED = "failed"


class PlatformType(str, Enum):
    """平台类型"""
    TWITTER = "twitter"
    REDDIT = "reddit"


@dataclass
class SimulationState:
    """模拟状态"""
    simulation_id: str
    project_id: str
    graph_id: str
    
    # 平台启用状态
    enable_twitter: bool = True
    enable_reddit: bool = True
    
    # 状态
    status: SimulationStatus = SimulationStatus.CREATED
    
    # 准备阶段数据
    entities_count: int = 0
    profiles_count: int = 0
    entity_types: List[str] = field(default_factory=list)
    
    # 配置生成信息
    profiles_generated: bool = False
    config_generated: bool = False
    config_reasoning: str = ""
    
    # 运行时数据
    current_round: int = 0
    twitter_status: str = "not_started"
    reddit_status: str = "not_started"
    
    # 时间戳
    created_at: str = field(default_factory=lambda: datetime.now().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.now().isoformat())
    
    # 错误信息
    error: Optional[str] = None
    
    def to_dict(self) -> Dict[str, Any]:
        """完整状态字典（内部使用）"""
        return {
            "simulation_id": self.simulation_id,
            "project_id": self.project_id,
            "graph_id": self.graph_id,
            "enable_twitter": self.enable_twitter,
            "enable_reddit": self.enable_reddit,
            "status": self.status.value,
            "entities_count": self.entities_count,
            "profiles_count": self.profiles_count,
            "entity_types": self.entity_types,
            "profiles_generated": self.profiles_generated,
            "config_generated": self.config_generated,
            "config_reasoning": self.config_reasoning,
            "current_round": self.current_round,
            "twitter_status": self.twitter_status,
            "reddit_status": self.reddit_status,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "error": self.error,
        }
    
    def get_default_platform(self) -> str:
        """根据启用状态返回默认平台"""
        if self.enable_twitter and self.enable_reddit:
            return "reddit"  # 两者都启用时保持原默认
        elif self.enable_twitter:
            return "twitter"
        else:
            return "reddit"

    def to_simple_dict(self) -> Dict[str, Any]:
        """简化状态字典（API返回使用）"""
        return {
            "simulation_id": self.simulation_id,
            "project_id": self.project_id,
            "graph_id": self.graph_id,
            "status": self.status.value,
            "entities_count": self.entities_count,
            "profiles_count": self.profiles_count,
            "entity_types": self.entity_types,
            "profiles_generated": self.profiles_generated,
            "config_generated": self.config_generated,
            "error": self.error,
        }


class SimulationManager:
    """
    模拟管理器
    
    核心功能：
    1. 从Zep图谱读取实体并过滤
    2. 生成OASIS Agent Profile
    3. 使用LLM智能生成模拟配置参数
    4. 准备预设脚本所需的所有文件
    """
    
    # 模拟数据存储目录
    SIMULATION_DATA_DIR = Config.OASIS_SIMULATION_DATA_DIR
    
    def __init__(self):
        # 确保目录存在
        os.makedirs(self.SIMULATION_DATA_DIR, exist_ok=True)
        
        # 内存中的模拟状态缓存
        self._simulations: Dict[str, SimulationState] = {}
    
    def _get_simulation_dir(self, simulation_id: str) -> str:
        """获取模拟数据目录"""
        sim_dir = os.path.join(self.SIMULATION_DATA_DIR, simulation_id)
        os.makedirs(sim_dir, exist_ok=True)
        return sim_dir
    
    def _save_simulation_state(self, state: SimulationState):
        """保存模拟状态到文件"""
        sim_dir = self._get_simulation_dir(state.simulation_id)
        state_file = os.path.join(sim_dir, "state.json")
        
        state.updated_at = datetime.now().isoformat()
        
        with open(state_file, 'w', encoding='utf-8') as f:
            json.dump(state.to_dict(), f, ensure_ascii=False, indent=2)
        
        self._simulations[state.simulation_id] = state
    
    def _load_simulation_state(self, simulation_id: str) -> Optional[SimulationState]:
        """从文件加载模拟状态"""
        if simulation_id in self._simulations:
            return self._simulations[simulation_id]
        
        sim_dir = self._get_simulation_dir(simulation_id)
        state_file = os.path.join(sim_dir, "state.json")
        
        if not os.path.exists(state_file):
            return None
        
        with open(state_file, 'r', encoding='utf-8') as f:
            data = json.load(f)
        
        state = SimulationState(
            simulation_id=simulation_id,
            project_id=data.get("project_id", ""),
            graph_id=data.get("graph_id", ""),
            enable_twitter=data.get("enable_twitter", True),
            enable_reddit=data.get("enable_reddit", True),
            status=SimulationStatus(data.get("status", "created")),
            entities_count=data.get("entities_count", 0),
            profiles_count=data.get("profiles_count", 0),
            entity_types=data.get("entity_types", []),
            profiles_generated=data.get("profiles_generated", False),
            config_generated=data.get("config_generated", False),
            config_reasoning=data.get("config_reasoning", ""),
            current_round=data.get("current_round", 0),
            twitter_status=data.get("twitter_status", "not_started"),
            reddit_status=data.get("reddit_status", "not_started"),
            created_at=data.get("created_at", datetime.now().isoformat()),
            updated_at=data.get("updated_at", datetime.now().isoformat()),
            error=data.get("error"),
        )
        
        self._simulations[simulation_id] = state
        return state
    
    def create_simulation(
        self,
        project_id: str,
        graph_id: str,
        enable_twitter: bool = True,
        enable_reddit: bool = True,
    ) -> SimulationState:
        """
        创建新的模拟
        
        Args:
            project_id: 项目ID
            graph_id: Zep图谱ID
            enable_twitter: 是否启用Twitter模拟
            enable_reddit: 是否启用Reddit模拟
            
        Returns:
            SimulationState
        """
        import uuid
        simulation_id = f"sim_{uuid.uuid4().hex[:12]}"
        
        state = SimulationState(
            simulation_id=simulation_id,
            project_id=project_id,
            graph_id=graph_id,
            enable_twitter=enable_twitter,
            enable_reddit=enable_reddit,
            status=SimulationStatus.CREATED,
        )
        
        self._save_simulation_state(state)
        logger.info(f"创建模拟: {simulation_id}, project={project_id}, graph={graph_id}")
        
        return state
    
    def prepare_simulation(
        self,
        simulation_id: str,
        simulation_requirement: str,
        document_text: str,
        defined_entity_types: Optional[List[str]] = None,
        use_llm_for_profiles: bool = True,
        progress_callback: Optional[callable] = None,
        parallel_profile_count: int = 3,
        max_agents: Optional[int] = None,
        allow_legacy_profile_recovery: bool = False,
    ) -> SimulationState:
        """
        准备模拟环境（全程自动化）
        
        步骤：
        1. 从Zep图谱读取并过滤实体
        2. 为每个实体生成OASIS Agent Profile（可选LLM增强，支持并行）
        3. 使用LLM智能生成模拟配置参数（时间、活跃度、发言频率等）
        4. 保存配置文件和Profile文件
        5. 复制预设脚本到模拟目录
        
        Args:
            simulation_id: 模拟ID
            simulation_requirement: 模拟需求描述（用于LLM生成配置）
            document_text: 原始文档内容（用于LLM理解背景）
            defined_entity_types: 预定义的实体类型（可选）
            use_llm_for_profiles: 是否使用LLM生成详细人设
            progress_callback: 进度回调函数 (stage, progress, message)
            parallel_profile_count: 并行生成人设的数量，默认3
            
        Returns:
            SimulationState
        """
        state = self._load_simulation_state(simulation_id)
        if not state:
            raise ValueError(f"模拟不存在: {simulation_id}")
        previous_state = state.to_dict()
        
        try:
            state.status = SimulationStatus.PREPARING
            state.error = None
            state.profiles_generated = False
            state.config_generated = False
            state.config_reasoning = ""
            self._save_simulation_state(state)
            
            sim_dir = self._get_simulation_dir(simulation_id)
            
            # ========== 阶段1: 读取并过滤实体 ==========
            if progress_callback:
                progress_callback("reading", 0, t('progress.connectingZepGraph'))
            
            reader = ZepEntityReader()
            from ..models.project import ProjectManager
            project=ProjectManager.get_project(state.project_id)
            
            if progress_callback:
                progress_callback("reading", 30, t('progress.readingNodeData'))
            
            filtered = reader.filter_defined_entities(
                graph_id=state.graph_id,
                defined_entity_types=defined_entity_types,
                ontology=project.ontology if project else None,
                enrich_with_edges=True
            )
            if max_agents is not None:
                if not isinstance(max_agents,int) or isinstance(max_agents,bool) or max_agents < 2:
                    raise ValueError('主体数量需要为不少于2的整数')
                if max_agents > filtered.filtered_count:
                    raise ValueError('主体数量超过材料图谱的可用行动角色')
                filtered.entities = sorted(filtered.entities,key=lambda entity:(entity.name,entity.uuid))[:max_agents]
                filtered.filtered_count = len(filtered.entities)
                filtered.entity_types = {entity.get_entity_type() for entity in filtered.entities}
            
            state.entities_count = filtered.filtered_count
            state.entity_types = list(filtered.entity_types)
            
            if progress_callback:
                progress_callback(
                    "reading", 100,
                    t('progress.readingComplete', count=filtered.filtered_count),
                    current=filtered.filtered_count,
                    total=filtered.filtered_count
                )
            
            if filtered.filtered_count == 0:
                state.status = SimulationStatus.FAILED
                state.error = "没有找到符合条件的实体（行动角色）；请审核本体is_actor=true的角色及筛选条件。设施、平台、规则和资料仍保留在图谱中，不生成模拟主体。"
                self._save_simulation_state(state)
                raise ValueError(state.error)
            
            # ========== 阶段2: 生成Agent Profile ==========
            total_entities = len(filtered.entities)
            
            if progress_callback:
                progress_callback(
                    "generating_profiles", 0,
                    t('progress.startGenerating'),
                    current=0,
                    total=total_entities
                )
            
            # 传入graph_id以启用Zep检索功能，获取更丰富的上下文
            generator = OasisProfileGenerator(graph_id=state.graph_id)
            
            def profile_progress(current, total, msg):
                if progress_callback:
                    progress_callback(
                        "generating_profiles", 
                        int(current / total * 100), 
                        msg,
                        current=current,
                        total=total,
                        item_name=msg
                    )
            
            # 设置实时保存的文件路径（优先使用 Reddit JSON 格式）
            realtime_output_path = None
            realtime_platform = "reddit"
            if state.enable_reddit:
                realtime_output_path = os.path.join(sim_dir, "reddit_profiles.json")
                realtime_platform = "reddit"
            elif state.enable_twitter:
                realtime_output_path = os.path.join(sim_dir, "twitter_profiles.csv")
                realtime_platform = "twitter"

            experiment_path = os.path.join(sim_dir, 'experiment.json')
            experiment = {}
            if os.path.isfile(experiment_path):
                with open(experiment_path, encoding='utf-8') as handle:
                    experiment = json.load(handle)
            frozen_context = {'simulation_id': simulation_id,
                              'document_sha256': _profile_hash(document_text),
                              'requirement_sha256': _profile_hash(simulation_requirement),
                              'frozen_graph_sha256': _frozen_profile_graph_hash(state.graph_id),
                              'experiment': {key: experiment.get(key) for key in ('simulation_id', 'project_id',
                                  'workflow_id', 'model', 'base_graph_id', 'run_graph_id', 'selection', 'created_at')}}
            checkpoint_path = os.path.join(sim_dir, 'profile_checkpoints.json')
            legacy_contract = None
            if allow_legacy_profile_recovery and not os.path.isfile(checkpoint_path):
                selection = experiment.get('selection', {})
                if (Config.GRAPH_BACKEND != 'local' or not use_llm_for_profiles or
                        not state.enable_reddit or experiment.get('simulation_id') != simulation_id or
                        experiment.get('project_id') != state.project_id or experiment.get('run_graph_id') != state.graph_id or
                        experiment.get('model') != generator.model_name or selection.get('actor_count') != max_agents or
                        selection.get('entity_types') != defined_entity_types or
                        previous_state.get('current_round') != 0 or previous_state.get('config_generated') is True or
                        any(previous_state.get(key) != 'not_started' for key in ('twitter_status', 'reddit_status')) or
                        any(os.path.exists(os.path.join(sim_dir, name)) for name in ('run_state.json',
                            'twitter_simulation.db', 'reddit_simulation.db', 'env_status.json', 'simulation_config.json'))):
                    raise ValueError('旧画像恢复的冻结实验、模型、选角或未运行状态不匹配；拒绝复用')
                _verify_unmodified_local_clone(experiment.get('base_graph_id'), state.graph_id)
                checkpoint = ProfileCheckpoint(checkpoint_path, filtered.entities, graph_id=state.graph_id,
                    model=generator.model_name, use_llm=use_llm_for_profiles, frozen_context=frozen_context)
                legacy_contract = {'unstarted_frozen_clone': True, 'entity_order': checkpoint.identity,
                                   'checkpoint_contract_hash': checkpoint.contract_hash}
            
            profiles = generator.generate_profiles_from_entities(
                entities=filtered.entities,
                use_llm=use_llm_for_profiles,
                progress_callback=profile_progress,
                graph_id=state.graph_id,  # 传入graph_id用于Zep检索
                parallel_count=parallel_profile_count,  # 并行生成数量
                realtime_output_path=realtime_output_path,  # 实时保存路径
                output_platform=realtime_platform,  # 输出格式
                checkpoint_path=checkpoint_path,
                frozen_context=frozen_context,
                legacy_recovery_contract=legacy_contract,
            )
            
            state.profiles_count = len(profiles)
            state.profiles_generated = len(profiles) > 0
            self._save_simulation_state(state)
            
            # 保存Profile文件（注意：Twitter使用CSV格式，Reddit使用JSON格式）
            # Reddit 已经在生成过程中实时保存了，这里再保存一次确保完整性
            if progress_callback:
                progress_callback(
                    "generating_profiles", 95,
                    t('progress.savingProfiles'),
                    current=total_entities,
                    total=total_entities
                )
            
            if state.enable_reddit:
                generator.save_profiles(
                    profiles=profiles,
                    file_path=os.path.join(sim_dir, "reddit_profiles.json"),
                    platform="reddit"
                )
            
            if state.enable_twitter:
                # Twitter使用CSV格式！这是OASIS的要求
                generator.save_profiles(
                    profiles=profiles,
                    file_path=os.path.join(sim_dir, "twitter_profiles.csv"),
                    platform="twitter"
                )
            
            if progress_callback:
                progress_callback(
                    "generating_profiles", 100,
                    t('progress.profilesComplete', count=len(profiles)),
                    current=len(profiles),
                    total=len(profiles)
                )
            
            # ========== 阶段3: LLM智能生成模拟配置 ==========
            if progress_callback:
                progress_callback(
                    "generating_config", 0,
                    t('progress.analyzingRequirements'),
                    current=0,
                    total=3
                )
            
            config_generator = SimulationConfigGenerator()
            
            if progress_callback:
                progress_callback(
                    "generating_config", 30,
                    t('progress.callingLLMConfig'),
                    current=1,
                    total=3
                )
            
            def config_progress(current, total, message):
                if progress_callback:
                    progress_callback(
                        'generating_config', 10 + int(50 * current / max(total, 1)),
                        message, current=current, total=total, item_name=message)

            sim_params = config_generator.generate_config(
                simulation_id=simulation_id,
                project_id=state.project_id,
                graph_id=state.graph_id,
                simulation_requirement=simulation_requirement,
                document_text=document_text,
                entities=filtered.entities,
                enable_twitter=state.enable_twitter,
                enable_reddit=state.enable_reddit,
                progress_callback=config_progress
            )
            
            if progress_callback:
                progress_callback(
                    "generating_config", 70,
                    t('progress.savingConfigFiles'),
                    current=2,
                    total=3
                )
            
            # 保存配置文件
            config_path = os.path.join(sim_dir, "simulation_config.json")
            with open(config_path, 'w', encoding='utf-8') as f:
                config_data=json.loads(sim_params.to_json())
                config_data["recommendation_strategy"]="random" if Config.GRAPH_BACKEND == "local" else "twhin-bert"
                json.dump(config_data,f,ensure_ascii=False,indent=2)
            
            state.config_generated = True
            state.config_reasoning = sim_params.generation_reasoning
            
            if progress_callback:
                progress_callback(
                    "generating_config", 100,
                    t('progress.configComplete'),
                    current=3,
                    total=3
                )
            
            # 注意：运行脚本保留在 backend/scripts/ 目录，不再复制到模拟目录
            # 启动模拟时，simulation_runner 会从 scripts/ 目录运行脚本
            
            # 更新状态
            state.status = SimulationStatus.READY
            self._save_simulation_state(state)
            
            logger.info(f"模拟准备完成: {simulation_id}, "
                       f"entities={state.entities_count}, profiles={state.profiles_count}")
            
            return state
            
        except Exception as e:
            logger.error(f"模拟准备失败: {simulation_id}, error={str(e)}")
            import traceback
            logger.error(traceback.format_exc())
            state.status = SimulationStatus.FAILED
            state.error = str(e)
            self._save_simulation_state(state)
            raise
    
    def get_simulation(self, simulation_id: str) -> Optional[SimulationState]:
        """获取模拟状态"""
        return self._load_simulation_state(simulation_id)
    
    def list_simulations(self, project_id: Optional[str] = None) -> List[SimulationState]:
        """列出所有模拟"""
        simulations = []
        
        if os.path.exists(self.SIMULATION_DATA_DIR):
            for sim_id in os.listdir(self.SIMULATION_DATA_DIR):
                # 跳过隐藏文件（如 .DS_Store）和非目录文件
                sim_path = os.path.join(self.SIMULATION_DATA_DIR, sim_id)
                if sim_id.startswith('.') or not os.path.isdir(sim_path):
                    continue
                
                state = self._load_simulation_state(sim_id)
                if state:
                    if project_id is None or state.project_id == project_id:
                        simulations.append(state)
        
        return simulations
    
    def get_profiles(self, simulation_id: str, platform: str = None) -> List[Dict[str, Any]]:
        """获取模拟的Agent Profile"""
        state = self._load_simulation_state(simulation_id)
        if not state:
            raise ValueError(f"模拟不存在: {simulation_id}")

        if platform is None:
            platform = state.get_default_platform()

        if platform not in {"twitter", "reddit"}:
            raise ValueError(f"不支持的平台: {platform}")

        sim_dir = self._get_simulation_dir(simulation_id)
        profile_path = os.path.join(
            sim_dir,
            "twitter_profiles.csv" if platform == "twitter" else "reddit_profiles.json",
        )
        
        if not os.path.exists(profile_path):
            return []

        if platform == "twitter":
            import csv

            with open(profile_path, 'r', encoding='utf-8', newline='') as f:
                return list(csv.DictReader(f))

        with open(profile_path, 'r', encoding='utf-8') as f:
            return json.load(f)
    
    def get_simulation_config(self, simulation_id: str) -> Optional[Dict[str, Any]]:
        """获取模拟配置"""
        sim_dir = self._get_simulation_dir(simulation_id)
        config_path = os.path.join(sim_dir, "simulation_config.json")
        
        if not os.path.exists(config_path):
            return None
        
        with open(config_path, 'r', encoding='utf-8') as f:
            return json.load(f)
    
    def get_run_instructions(self, simulation_id: str) -> Dict[str, str]:
        """获取运行说明"""
        sim_dir = self._get_simulation_dir(simulation_id)
        config_path = os.path.join(sim_dir, "simulation_config.json")
        scripts_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../scripts'))
        
        return {
            "simulation_dir": sim_dir,
            "scripts_dir": scripts_dir,
            "config_file": config_path,
            "commands": {
                "twitter": f"python {scripts_dir}/run_twitter_simulation.py --config {config_path}",
                "reddit": f"python {scripts_dir}/run_reddit_simulation.py --config {config_path}",
                "parallel": f"python {scripts_dir}/run_parallel_simulation.py --config {config_path}",
            },
            "instructions": (
                f"1. 激活conda环境: conda activate MiroFish\n"
                f"2. 运行模拟 (脚本位于 {scripts_dir}):\n"
                f"   - 单独运行Twitter: python {scripts_dir}/run_twitter_simulation.py --config {config_path}\n"
                f"   - 单独运行Reddit: python {scripts_dir}/run_reddit_simulation.py --config {config_path}\n"
                f"   - 并行运行双平台: python {scripts_dir}/run_parallel_simulation.py --config {config_path}"
            )
        }
