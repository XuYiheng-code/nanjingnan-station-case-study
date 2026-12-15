"""Attach the already running studio service to the existing Hub HTTPS site."""
from pathlib import Path
import shutil
import subprocess
from datetime import datetime,timezone

root=Path('/opt/policy-workbench')
nginx=Path('/etc/nginx/conf.d/hubcoord.conf')
home=Path('/opt/hubcoord/current/nanjing-south-hubcoord/static/index.html')
backup=root/'backups'/datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S');backup.mkdir(parents=True)
shutil.copy2(nginx,backup/'hubcoord.conf');shutil.copy2(home,backup/'index.html')
config=nginx.read_text();original_home=home.read_text()
if 'location ^~ /studio/' not in config:
    marker='    # Large competition films are served directly by Nginx'
    assert marker in config,'HTTPS Hub insertion anchor missing'
    fragment=(root/'nginx-studio.conf').read_text()
    config=config.replace(marker,'\n'.join('    '+line if line else '' for line in fragment.splitlines())+'\n\n'+marker,1)
old='<a href="demo.html"><span>04</span><strong>协同智能体</strong><small>线索整理 · 协同议题卡生成</small></a>'
new='<a href="studio/"><span>04</span><strong>策研工作台</strong><small>案例分析 · 政策推演 · 多主体互动</small></a>'
assert old in original_home or new in original_home,'Homepage entry did not match expected source'
try:
    nginx.write_text(config)
    subprocess.run(['nginx','-t'],check=True)
    home.write_text(original_home.replace(old,new))
    subprocess.run(['systemctl','reload','nginx'],check=True)
except Exception:
    shutil.copy2(backup/'hubcoord.conf',nginx);shutil.copy2(backup/'index.html',home)
    subprocess.run(['nginx','-t'],check=False)
    raise
print('Hub studio route and homepage entry activated; backup:',backup)
