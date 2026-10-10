# EVSir Enterprise（B端产品）

面向企业与付费个人的数据情报平台，基于 EVSir 2.0 能力改造。

## 目录结构

```
evsir_enterprise/
├── README.md               # 本文件
├── docs/
│   └── design-proposal.md  # 功能与菜单设计方案（待讨论确认）
├── apps/                   # B端前端应用（待建）
└── packages/               # B端后端模块（待建）
```

## 用户模型（v0.1 草案）

### 个人用户：免费 / 高级 / 钻石三档
- 免费：基础情报流（现有能力）
- 高级：对应现有 premium（图谱/脉络/趋势/AI分析师）
- 钻石：B端个人顶级（API访问、数据导出、专属研报——待确认）

### 企业用户：组织架构
- 企业（Organization）
  - 分公司（Branch，可选）
  - 席位（Seat，按席位计费）
  - 角色：owner（企业主）/ admin（管理员）/ member（成员）/ viewer（只读）

## 与 C 端的关系

- 复用 EVSir 2.0 的采集评分 pipeline、数据库、会员基础设施
- B端为独立产品目录，菜单与功能独立设计
- 企业版数据权限 > 钻石版（待确认）
