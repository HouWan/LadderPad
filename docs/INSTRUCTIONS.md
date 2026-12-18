# 扩展 PLC 指令

现有 20 条功能块指令都由 [src/instructions.ts](../src/instructions.ts) 注册。新增沿用现有引脚布局的功能块时，把定义加在同一文件，即可由指令库、搜索、属性表单、画布和导出复用。

## 添加一个带使能和数据输入输出的块

下面是开发示例。将其放在 `enable`、`enabled`、`source`、`destination` 的定义之后。

```ts
define("ABS_DEMO", {
  group: "数学运算",
  title: "绝对值示例",
  help: "EN 接通时，OUT 表示 IN 的绝对值。",
  types: ["INT", "DINT", "REAL"],
  pins: [enable, enabled, source("INT"), destination("INT")],
})
```

1. 使用唯一的指令代码。复用已有分组，或给 `group` 设置一个新名称。避免与位逻辑、程序控制和自定义分类重名。
2. 每个引脚用 `pin(key, title, type, row, side)` 声明。行号从 0 开始，默认方向为 `in`。同一行允许左右各一个引脚，键名在块内唯一。例：`pin("OUT", "目标地址", "WORD", 1, "out")`。
3. BOOL 引脚由相邻网格接线。比如 `logic("R", "复位", 1)` 在第二行创建输入。非 BOOL 引脚按键保存到 `params`。输入可填常数或地址，输出接受可写地址。
4. 固定类型指令省略 `types`。声明 `types` 后，首项为默认值，用户选择的类型会应用到全部非 BOOL 引脚。混合类型请逐引脚指定固定类型。带实例编号的定时器或计数器分别使用 `prefix: "T"`、`prefix: "C"`。
5. 特殊约束使用 `check(key, value)` 返回错误文案，通过时返回空字符串。参见 DIV 的除数检查。空值可留作草稿。增加数据类型时同步维护 `DataType`、`formats` 和 `operandError`。
6. 检查 [src/examples](../src/examples) 中的案例，必要时补充新工程。运行 `npm test` 和 `npm run build`，再用鼠标和触屏检查接线、参数错误提示、拖动、撤销、JSON 及图纸导出。

## 布局与数据约束

- [模型](../src/model.ts) 使用单格锚点和 `lanes` 记录跨度。例如 CTU 初始为 `[0, 1, 2]`，在 CU 与 R 之间插入一行后变为 `[0, 2, 3]`。始终使用 `lanes[pin.row]` 计算引脚实际位置。
- [编辑逻辑](../src/editing.ts) 中的 `insertRow`、`removeRow`、`wireBlock` 和 `connect` 维护网格。占用区下面的空格不能存放其他元件。新增操作沿用 `change` 的副本校验与撤销机制。
- [Block.tsx](../src/Block.tsx) 的 BlockShape 绘制图形，BlockForm 编辑属性。布尔引脚对应的真实触点和线圈由画布保存，避免在 `params` 中重复记录它们的地址。
- 当前通用布局支持每行一个输入和一个输出。扩展指令时，在 [模拟引擎](../src/simulator.ts) 中检查接线与求值逻辑，在 [扫描测试](../tests/simulator.test.mjs) 中覆盖正常输入和边界条件。项目中的比较和运算使用统一教学图形。

指令术语可参考 [Siemens S7-200 SMART 系统手册 V2.8](https://cache.industry.siemens.com/dl/files/610/109745610/att_1154700/v1/s7-200_SMART_system_manual_en-US.pdf)。
