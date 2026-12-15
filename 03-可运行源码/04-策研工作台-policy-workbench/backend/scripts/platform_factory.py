"""Explicit recommendation strategy for a closed policy discussion experiment."""
import os
from oasis.social_platform.channel import Channel
from oasis.social_platform.platform import Platform

def twitter_platform(config, database_path):
    strategy=config.get('recommendation_strategy', 'random' if os.getenv('GRAPH_BACKEND') == 'local' else 'twhin-bert')
    if strategy not in ('random','twhin-bert'):
        raise ValueError('Unsupported recommendation strategy')
    print(f'Policy discussion recommendation_strategy={strategy}')
    return Platform(db_path=database_path,channel=Channel(),recsys_type=strategy,
                    refresh_rec_post_count=2,max_rec_post_len=100 if strategy=='random' else 2,following_post_count=3)


def bind_agent_databases(agent_graph, database_path):
    """Bind OASIS prompt counters to each channel's actual SQLite database.

    OASIS 0.2.5 otherwise reads its package-level default even when make()
    receives an explicit database_path. An instance binding avoids both a write
    into read-only site-packages and cross-channel global environment races.
    """
    import sqlite3
    from contextlib import closing
    from oasis.social_agent.agent_environment import SocialEnvironment

    class SimulationEnvironment(SocialEnvironment):
        def count(self, field):
            with closing(sqlite3.connect(database_path)) as conn:
                row=conn.execute(f"SELECT {field} FROM user WHERE agent_id = ?",(self.action.agent_id,)).fetchone()
            return row[0] if row else 0

        async def get_followers_env(self):
            return self.followers_env_template.substitute(num_followers=self.count('num_followers'))

        async def get_follows_env(self):
            return self.follows_env_template.substitute(num_follows=self.count('num_followings'))

    for _,agent in agent_graph.get_agents():
        agent.env=SimulationEnvironment(agent.env.action)
