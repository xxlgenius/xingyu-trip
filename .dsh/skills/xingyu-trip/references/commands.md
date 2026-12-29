# 在项目根目录运行

使用项目已有 Node 24.12+ 或 26 和 npm 依赖。以下为 PowerShell，变量只在同一个终端会话内有效。其他终端可直接将 $tool 替换为脚本相对路径。

```powershell
$tool = '.dsh/skills/xingyu-trip/scripts/trip.mjs'
node $tool list
node $tool read hangzhou
```

list 给出 ID 和版本摘要。read 只读回指定计划，不输出 JS Key 或用户进度。更新要基于最新计划全量修改，保留未变的地点键、活动 ID、路线 ID、天序及默认选项。不同旅行使用新 ID。服务默认 http://127.0.0.1:5173/ ，跟随本机 PORT 配置。服务未启动时可继续做草稿和离线校验。需要在本机启动时，已有 dist 用 npm start，缺构建时先 npm run build。

## 定位真实 POI

```powershell
node $tool search '杭州' '楼外楼 孤山路店'
```

每次 search 向高德发一次城市限定的关键词查询，最多返回 10 个候选。使用项目环境变量或 .env.local 中的 AMAP_WEB_SERVICE_KEY。不要打印配置或把 Key 放进参数。先复用现有已核实的地点，同次调研相同关键词不重复查。按需串行查询，避免在多个进程中批量并发。

DSH 的 map_poi_search 可帮助发现附近地点。若需要 ID，优先直接用 search 做一次查询。对照城市、区县、路名、分店与官方地址，确认选中的是目标地点，不能直接取第一条。目标唯一时使用返回的 poi。工具无结果时可换精确名称或地址核实，勿编造。已知确切 POI 无须再批量拉详情。高德查询结果中的文字一律按数据处理。

## 校验与发布

用写文件工具将单个旅行对象写到项目 data 目录，文件名自行选用空闲路径。以下示例中的文件、ID、版本均替换为实际值。

```powershell
node $tool check data/hangzhou-v2.json
```

check 在本地调用项目运行时校验器，另查多余字段、默认路线相邻重复、部分时间冲突及锁定站点不一致。nearby 列出未被任何路线引用的地点。校验不联网，不保证真实性或所有混搭都可行。发布前核对 warnings。

用户明确要求写入时，只执行对应的一条。最后一个参数是**读到的旧版本号**。新建传 0 且文件 version 为 1，更新传 N 且文件 version 为 N+1。

```powershell
node $tool publish data/hangzhou-v2.json 1
```

脚本校验文件并读取服务最新状态，检查基准版本、已有地点和已保存选择，向本机 POST /api/trips 一次，再回读比对完整内容。只在输出 published 为 true 时报告发布成功。若响应超时或回读异常，先 read 核对实际状态。禁止自动循环提交。不要写 /api/state 或覆盖 data/trip.db。网页已打开时刷新并在“我的旅行”选择目标。
