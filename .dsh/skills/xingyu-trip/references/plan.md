# 行屿数据和备选设计

从项目根目录读取 trip.schema.json 查字段限制，src/model.ts 是运行时校验和排程依据。examples/hangzhou.json 展示多天、多个替换组和额外地点，examples/suzhou.json 展示单日两条路线。示例只用于学习结构，不作为最新营业或票价依据。

## 字段约定

| 层级 | 写法 |
| --- | --- |
| 旅行 | id 用稳定的英文、数字、下划线或连字符，最长 60 字符。version 从 1 递增。title、city、六位字符串 adcode、首日 date（YYYY-MM-DD）、people、places、days、notes 全部必填。天气按旅行所属城市查询，多城时说明局限。 |
| places | 最多 100 个地点。键是计划内的稳定简称，poi 是真实高德地点 ID。name 包含馆区或分店，type 用旅客能理解的短类别，minutes 是建议停留 5 至 720 分钟，price 是人民币人均活动预算，tip 是到场能用的建议。source 可填可信 HTTP(S) 链接，reminder 用于具体的行前确认事项。 |
| days | 1 至 30 个连续自然日。每天有 title、start 和 1 至 6 条 routes。start 是第一站开始时间。需要算酒店出发交通时把真实酒店作为第一站，明确计入的准备时间，不要虚构酒店。 |
| routes | id、name、desc 和 1 至 20 个 slots。首条默认。每条都描述这一天的完整顺序，desc 说明适用情境和取舍。 |
| slots | 同路线内 id 唯一。options 填 1 至 10 个不重复地点键，首个默认。label 可写午餐、晚餐等，智能建议按含“餐”的标签找餐饮。mode 是从上一站抵达本站的方式，walking、bicycling（自行车）、driving 或 transit，默认 walking。 |
| notes | 最多 40 条，每条不超过 120 字。记录适用日期、预算口径、来源核查时间和不确定性。 |

start 和 at 均为当地午夜起算的整数分钟，09:30 写 570，15:00 写 900。at 是希望抵达的时刻，提前会等待，不能用它表示最晚离开、预约开放窗口或列车发车时刻。仅给有意义的目标标 at，普通游览让网页自然顺延。required 为 true 会锁定该站并阻止采用无法按时到达该目标的调整。必须保留的活动在所有可切换路线中沿用相同 id、地点、时间和锁定状态。硬预约通常只给一个地点选项。

price 不含交通和住宿，不清楚时给有根据的预算并在 tip 或 notes 说明依据和不确定性。0 表示预算不计费，不能用来代替未知门票。避免同一张联票重复计费。不可扩展自定义交通时间、图片 URL、经纬度、评分、天气或评论字段。

## 如何做能混搭的预案

- 单点变化用一个 slot。餐馆按口味、距离、预算或排队风险做差异化，别只列同质店铺。同一 slot 的选项默认沿用主线的交通方式，网页可逐个选项调整前后两段。自驾行程按真实用车需求安排，不因距离短自动改为步行。
- 片段变化用同一天另一条 route。保留共同的前后站，替换中段。相同活动沿用同一 slot.id，网页会保留仍在 options 内的选择。原选择若不兼容，页面临时采用新路线首选并提示。不同活动不要复用同一 id。检查混搭后会不会重复到访、绕远或错过预约。
- 附近库不需要独立字段。把可顺路插入的地点写入 places，即使未放进任何路线也能从附近备选中选。网页按本次旅行中未列入当前日的地点展示，不保证按实际距离排序。tip 写明适合在哪两站之间加入。
- 只把用户需要的路线和独立选择组写入文件，不枚举笛卡尔积。用户保存多套组合由网页完成。

以下片段示意晴雨两条路线共用午餐和已预约活动。地点键须替换为本次调研的真实 places 键。

```json
{
  "title": "老城与展馆",
  "start": 540,
  "routes": [
    {
      "id": "walk", "name": "街巷漫步", "desc": "晴天沿河散步，午餐后去展馆。",
      "slots": [
        {"id":"river","options":["promenade"]},
        {"id":"lunch","label":"午餐","options":["noodles","bistro"]},
        {"id":"visit","options":["museum"],"mode":"transit","at":840,"required":true}
      ]
    },
    {
      "id": "rain", "name": "雨天室内", "desc": "上午改逛室内展，保留午餐选择和下午预约。",
      "slots": [
        {"id":"indoor","options":["gallery"]},
        {"id":"lunch","label":"午餐","options":["noodles","bistro"]},
        {"id":"visit","options":["museum"],"mode":"transit","at":840,"required":true}
      ]
    }
  ]
}
```
