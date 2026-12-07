"""Bundles src/*.js, src/style.css and build/data.js into one offline file: index.html.
Usage:  python src/build.py [build/data.js]"""
import os
import sys
ROOT=os.path.dirname(os.path.abspath(__file__))
S=lambda f: open(os.path.join(ROOT,f),encoding='utf-8').read()
css=S('style.css'); data=open(sys.argv[1] if len(sys.argv)>1 else 'build/data.js',encoding='utf-8').read()
js='\n'.join(S(f) for f in ['core.js','runner.js','admin.js'])
lic='''<!--
  Screenshot-based HSI usability testing tool (public demo build, v1.0)
  A single offline HTML file: open it in a current desktop browser (Chrome recommended).
  Experimenter passcode in this demo: 1234 (change it under 实验设置).
  The built-in screens are fictional demo displays. Replace them under 刺激材料, or import a
  full study definition (screens, tasks, hotspots, assignment) under 任务与热区 > 导入配置.
  MIT License. Copyright (c) 2026 Tao Qing, Xingyu Xiao, Youlong Xu.
  Permission is hereby granted, free of charge, to any person obtaining a copy of this software, to deal
  in the software without restriction, subject to including this notice. The software is provided
  "as is", without warranty of any kind.
-->'''
html=f'''<!DOCTYPE html>
{lic}
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>截图式界面可用性测试工具 · 演示版</title><style>{css}</style></head>
<body><div id="app"></div>
<script>{data}</script>
<script>{js}</script>
</body></html>'''
open('index.html','w',encoding='utf-8').write(html)
print(round(len(html.encode())/1e6,2),'MB')
